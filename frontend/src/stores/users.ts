// src/stores/users.ts
// prihlasenie, registracia a odhlasenie cez backend (UC1), stav a notifikacie (UC 8, 9)
// Prihlasenie drzi server v session (HttpOnly cookie), store si pamata iba profil.
import { defineStore } from 'pinia';
import { Notify } from 'quasar';
import type { Member, User, UserStatus } from '../types/models';
import type { UserStatusChangedEvent } from '../types/api';
import { ApiError, apiRequest, jsonBody } from '../services/api.ts';
import { disconnectSocket } from '../services/socket.ts';
import { useChannelsStore } from './channels.ts';
import { useMessagesStore } from './messages.ts';

interface UsersState {
  // Používatelia, ktorých poznáme (ja + členovia kanálov). Nie je to zoznam všetkých z DB.
  users: User[];
  currentUserId: number | null; // prihlásený používateľ, null -> nikto nie je prihlásený
  profileLoaded: boolean; // uz sme sa po starte appky (F5) spytali servera na session?
}

export interface RegisterData {
  firstName: string;
  lastName: string;
  nickName: string;
  email: string;
  password: string;
  passwordConfirmation: string;
}

// Posledný profil v localStorage: keď je appka (PWA) offline, nechá ma prihláseného.
// Session aj tak overí server, keď bude znova dostupný.
const PROFILE_KEY = 'vpwa:profile';

// Text chyby pre používateľa. Server posiela slovenské hlášky validácie.
function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return 'Server je nedostupný, skús to znova';
}

export const useUsersStore = defineStore('users', {
  state: (): UsersState => ({
    users: [],
    currentUserId: null,
    profileLoaded: false,
  }),

  getters: {
    currentUser: (state): User | undefined => state.users.find((u) => u.id === state.currentUserId),

    isLoggedIn: (state): boolean => state.currentUserId !== null,

    // Použitie: usersStore.userById(2)
    userById:
      (state) =>
      (id: number): User | undefined =>
        state.users.find((u) => u.id === id),

    userByNickName:
      (state) =>
      (nickName: string): User | undefined =>
        state.users.find((u) => u.nickName.toLowerCase() === nickName.toLowerCase()),
  },

  actions: {
    // Pridá alebo aktualizuje používateľa v zozname známych (napr. po načítaní členov kanála).
    // Člen kanála prichádza bez emailu a nastavení, preto údaje iba doplníme a už známe
    // (napr. môj email) neprepíšeme.
    rememberUser(user: Member | User): void {
      const index = this.users.findIndex((u) => u.id === user.id);
      const known = this.users[index];
      if (known) this.users[index] = { ...known, ...user };
      else this.users.push({ email: '', notifyMentionsOnly: false, ...user });
    },

    setCurrentUser(user: User): void {
      this.rememberUser(user);
      this.currentUserId = user.id;
      try {
        localStorage.setItem(PROFILE_KEY, JSON.stringify(user));
      } catch {
        // localStorage nedostupný – offline režim len nebude fungovať
      }
      // Po prihlásení načítame kanály a pozvánky a začneme ich priebežne obnovovať.
      useChannelsStore().startSync();
    },

    // Po F5 je store prázdny. Spýtame sa servera, či session cookie ešte platí.
    // Volá ho router guard pred prvou navigáciou.
    async fetchProfile(): Promise<void> {
      try {
        this.setCurrentUser(await apiRequest<User>('/account/profile'));
      } catch (error) {
        const cached = localStorage.getItem(PROFILE_KEY);
        if (error instanceof ApiError || !cached) {
          // Server odpovedal (401 = session neplatí) -> nie sme prihlásení
          this.currentUserId = null;
        } else {
          // Sieť/server nedostupný: ostaneme prihlásení s posledným profilom, sync nespúšťame.
          const user = JSON.parse(cached) as User;
          this.rememberUser(user);
          this.currentUserId = user.id;
          Notify.create({ type: 'warning', message: 'Si offline – server je nedostupný' });
          // Po návrate siete overíme session a spustíme sync (setCurrentUser).
          window.addEventListener('online', () => void this.fetchProfile(), { once: true });
        }
      }
      this.profileLoaded = true;
    },

    // Vráti null pri úspechu, inak text chyby (LoginPage ho ukáže).
    async login(email: string, password: string): Promise<string | null> {
      try {
        const user = await apiRequest<User>('/auth/login', jsonBody('POST', { email, password }));
        this.setCurrentUser(user);
        return null;
      } catch (error) {
        // 400 = zlý email alebo heslo (server neprezradí, ktoré z toho)
        if (error instanceof ApiError && error.status === 400) return 'Nesprávny email alebo heslo';
        return errorText(error);
      }
    },

    // Registrácia, po nej je používateľ rovno prihlásený (UC1).
    // Unikátnosť nicku a emailu overuje server, chyba príde ako 422 so slovenskou hláškou.
    async register(data: RegisterData): Promise<string | null> {
      try {
        const user = await apiRequest<User>('/auth/signup', jsonBody('POST', data));
        this.setCurrentUser(user);
        return null;
      } catch (error) {
        return errorText(error);
      }
    },

    async logout(): Promise<void> {
      try {
        await apiRequest('/account/logout', { method: 'POST' });
      } catch {
        // aj keď server neodpovie, lokálne dáta nižšie zmažeme
      }
      this.clearLocalData();
    },

    // Po odhlásení alebo 401 nesmú v prehliadači ostať dáta predošlého používateľa.
    clearLocalData(): void {
      this.users = [];
      this.currentUserId = null;
      localStorage.removeItem(PROFILE_KEY);
      useChannelsStore().stopSync();
      // Socket je overený session cookie – ďalší používateľ dostane nové pripojenie (A7).
      disconnectSocket();
      useChannelsStore().$reset();
      useMessagesStore().clearSession();
    },

    // Zmena stavu prihláseného používateľa (UC 9). Ostatní ho uvidia v zozname členov.
    // Vráti null pri úspechu, inak text chyby (UserMenu ho ukáže).
    async setStatus(status: UserStatus): Promise<string | null> {
      const me = this.currentUser;
      if (!me) return 'Nie si prihlásený';

      const previous = me.status;
      if (previous === status) return null;

      try {
        // Server stav ulozi a vrati moj profil, oznami ho aj ostatnym (user.status.changed)
        const user = await apiRequest<User>('/account/status', jsonBody('PATCH', { status }));
        this.rememberUser(user);
      } catch (error) {
        return errorText(error);
      }

      // Z offline do online/DND: pocas offline nam server nic neposielal, dobehneme to
      if (previous === 'offline') void this.syncAfterOffline();
      return null;
    },

    // user.status.changed zo socketu (UC 9): niekto z mojich kanálov alebo ja v inej karte.
    onStatusChanged(event: UserStatusChangedEvent): void {
      const user = this.userById(event.userId);
      // Nepoznáme ho (nie je v načítaných členoch) – stav príde s ním pri načítaní členov.
      if (!user) return;

      const wasOffline = user.status === 'offline';
      user.status = event.status;

      // Prepol som sa do online v inej karte – aj táto karta musí dobehnúť zmeškané.
      if (event.userId === this.currentUserId && wasOffline && event.status !== 'offline') {
        void this.syncAfterOffline();
      }
    },

    // Po návrate z offline: kanály a pozvánky + zmeškané správy aktívneho kanála.
    // recoverMissed načíta všetky nové stránky od poslednej správy, ktorú máme.
    async syncAfterOffline(): Promise<void> {
      const channels = useChannelsStore();
      await channels.refresh();

      const channelId = channels.activeChannelId;
      if (channelId === null) return;
      await useMessagesStore().recoverMissed(
        channelId,
        () => channels.activeChannelId === channelId,
      );
    },

    // UC 8: notifikácie iba pre správy, ktoré ma zmieňujú (@nickname).
    // Nastavenie je na serveri, lebo príjemcov notifikácií vyberá server.
    // Vráti null pri úspechu, inak text chyby (UserMenu ho ukáže).
    async setNotifyMentionsOnly(value: boolean): Promise<string | null> {
      try {
        const user = await apiRequest<User>(
          '/account/preferences',
          jsonBody('PATCH', { notifyMentionsOnly: value }),
        );
        this.rememberUser(user);
        return null;
      } catch (error) {
        return errorText(error);
      }
    },
  },
});
