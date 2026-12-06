<!-- Prihlásený používateľ: zmena stavu (UC 9) a nastavenie notifikácií (UC 8).
     Vlastník: Maksym (B5, B6). -->
<template>
  <q-btn v-if="me" flat no-caps class="user-menu" aria-label="Stav a nastavenie notifikácií">
    <!-- Avatar + bodka stavu v obale (q-avatar orezáva obsah, bodka by sa nezmestila).
     Trieda bodky sa skladá zo stavu: status-dot--online / --dnd / --offline. -->
    <span class="user-menu-avatar">
      <q-avatar
        size="34px"
        font-size="12px"
        class="user-avatar"
        :style="{ '--hue': avatarHue(me.id) }"
      >
        {{ initials(me.firstName, me.lastName) }}
      </q-avatar>
      <span class="status-dot" :class="'status-dot--' + me.status" aria-hidden="true" />
    </span>
    <span class="user-menu-text">
      <span class="user-menu-name">{{ me.firstName }} {{ me.lastName }}</span>
      <span class="user-menu-status">{{ statusLabel(me.status) }}</span>
    </span>

    <!-- Menu sa otvorí po kliknutí na tlačidlo, NAD ním (anchor/self), lebo tlačidlo je dole. -->
    <q-menu
      anchor="top left"
      self="bottom left"
      :offset="[0, 8]"
      @before-show="permission = currentPermission()"
    >
      <q-list dense class="user-menu-list">
        <!-- Kto som: rovnaké údaje, aké vidia ostatní (nick používajú v @zmienkach). -->
        <div class="user-menu-head">
          <q-avatar
            size="40px"
            font-size="14px"
            class="user-avatar"
            :style="{ '--hue': avatarHue(me.id) }"
          >
            {{ initials(me.firstName, me.lastName) }}
          </q-avatar>
          <div class="user-menu-head-text">
            <div class="user-menu-name">{{ me.firstName }} {{ me.lastName }}</div>
            <div class="user-menu-nick">@{{ me.nickName }}</div>
          </div>
        </div>

        <q-separator />

        <q-item-label header>Stav</q-item-label>
        <q-item
          v-for="option in statusOptions"
          :key="option.value"
          v-close-popup
          clickable
          :active="me.status === option.value"
          active-class="user-menu-active"
          @click="changeStatus(option.value)"
        >
          <q-item-section avatar>
            <span class="status-dot status-dot--inline" :class="'status-dot--' + option.value" />
          </q-item-section>
          <q-item-section>
            <q-item-label>{{ option.label }}</q-item-label>
            <q-item-label caption>{{ option.hint }}</q-item-label>
          </q-item-section>
          <!-- Aktívny stav má aj fajku, nie len farbu (prístupnosť). -->
          <q-item-section v-if="me.status === option.value" side>
            <q-icon name="check" size="18px" class="user-menu-check" />
          </q-item-section>
        </q-item>

        <q-separator />

        <q-item-label header>Notifikácie</q-item-label>
        <!-- tag="label" = klik kamkoľvek na riadok prepne toggle; bez v-close-popup, menu ostane otvorené. -->
        <q-item tag="label">
          <q-item-section avatar>
            <q-icon name="alternate_email" size="18px" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Iba adresované správy</q-item-label>
            <q-item-label caption>Len správy s @{{ me.nickName }}</q-item-label>
          </q-item-section>
          <q-item-section side>
            <!-- :model-value + @update:model-value namiesto v-model: zmena ide cez akciu store,
            nie priamym zápisom do cudzieho store (v-model je len skratka týchto dvoch). -->
            <q-toggle :model-value="me.notifyMentionsOnly" @update:model-value="setMentionsOnly" />
          </q-item-section>
        </q-item>

        <!-- Systémové notifikácie musí povoliť prehliadač. Žiadosť smie prísť iba po kliknutí
        používateľa (Firefox/Safari inak žiadosť ignorujú), preto samostatná položka. -->
        <q-item v-if="permission === 'default'" clickable @click="askPermission">
          <q-item-section avatar>
            <q-icon name="notifications_active" size="18px" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Povoliť notifikácie</q-item-label>
            <q-item-label caption>Prehliadač sa opýta na povolenie</q-item-label>
          </q-item-section>
        </q-item>
        <!-- Povolené: tlačidlo na skúšobnú notifikáciu (overí aj nastavenia systému). -->
        <q-item v-else-if="permission === 'granted'" clickable @click="testNotification">
          <q-item-section avatar>
            <q-icon name="notifications" size="18px" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Notifikácie sú povolené</q-item-label>
            <q-item-label caption>Klikni pre skúšobnú notifikáciu</q-item-label>
          </q-item-section>
        </q-item>
        <q-item v-else-if="permission === 'denied'">
          <q-item-section avatar>
            <q-icon name="notifications_off" size="18px" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Notifikácie sú zablokované</q-item-label>
            <q-item-label caption>Povoľ ich v nastaveniach stránky v prehliadači</q-item-label>
          </q-item-section>
        </q-item>
        <q-item v-else>
          <q-item-section avatar>
            <q-icon name="notifications_off" size="18px" />
          </q-item-section>
          <q-item-section>
            <q-item-label>Notifikácie nie sú dostupné</q-item-label>
            <q-item-label caption>Otvor aplikáciu cez https alebo http://localhost</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </q-menu>
  </q-btn>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { mapStores } from 'pinia';
import { Notify } from 'quasar';
import { useUsersStore } from '../stores/users';
import type { User, UserStatus } from '../types/models';
import { avatarHue, initials } from '../utils/avatar';
import { showSystemNotification } from '../utils/notifications';

// Stav povolenia systémových notifikácií; 'unsupported' = prehliadač Notification API nemá.
type PermissionState = NotificationPermission | 'unsupported';

// Notification API funguje iba v bezpečnom kontexte (https alebo localhost). Cez LAN IP
// (http://192.168…) prehliadač žiadosť rovno zamietne, preto to hlásime ako nedostupné.
// https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts
function currentPermission(): PermissionState {
  if (typeof Notification === 'undefined' || !window.isSecureContext) return 'unsupported';
  return Notification.permission;
}

// Stavy podľa UC 9 a čo pre používateľa znamenajú. value = čo sa ukladá (UserStatus),
// label = čo sa zobrazí, hint = vysvetlenie pod ním.
const STATUS_OPTIONS: { value: UserStatus; label: string; hint: string }[] = [
  { value: 'online', label: 'Online', hint: 'Správy aj notifikácie' },
  { value: 'dnd', label: 'Nerušiť', hint: 'Bez notifikácií' },
  { value: 'offline', label: 'Offline', hint: 'Neprichádzajú nové správy' },
];

export default defineComponent({
  name: 'UserMenu',

  // Konštantu zhora treba dať do data, inak ju šablóna (v-for) nevidí.
  data() {
    return {
      statusOptions: STATUS_OPTIONS,
      // Notification.permission nie je reaktívne, kópiu po zmene prepíšeme sami.
      permission: currentPermission(),
    };
  },

  // Prihlásený používateľ (skratka pre šablónu).
  computed: {
    ...mapStores(useUsersStore),

    me(): User | undefined {
      return this.usersStore.currentUser;
    },
  },

  methods: {
    // Funkcie z utils treba pridať do methods, inak ich šablóna nevidí.
    avatarHue,
    initials,
    currentPermission,

    // 'dnd' → 'Nerušiť' (text pod menom); ?? status = poistka, keby stav v zozname nebol.
    statusLabel(status: UserStatus): string {
      return STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
    },

    // Zmena stavu ide na server (UC9); pri chybe stav ostane pôvodný a ukážeme hlášku.
    async changeStatus(status: UserStatus): Promise<void> {
      const error = await this.usersStore.setStatus(status);
      if (error) Notify.create({ type: 'negative', message: error });
    },

    // Volá ju toggle s novou hodnotou; nastavenie sa uloží na serveri (UC 8).
    async setMentionsOnly(value: boolean): Promise<void> {
      const error = await this.usersStore.setNotifyMentionsOnly(value);
      if (error) Notify.create({ type: 'negative', message: error });
    },

    // https://developer.mozilla.org/en-US/docs/Web/API/Notification/requestPermission_static
    async askPermission(): Promise<void> {
      if (currentPermission() === 'unsupported') {
        Notify.create({
          type: 'negative',
          message: 'Notifikácie fungujú iba cez https alebo http://localhost',
        });
        return;
      }
      this.permission = await Notification.requestPermission();
      if (this.permission === 'granted') {
        Notify.create({ type: 'positive', message: 'Notifikácie sú povolené' });
      } else if (this.permission === 'denied') {
        Notify.create({ type: 'negative', message: 'Prehliadač notifikácie zablokoval' });
      }
    },

    // Skúšobná notifikácia; ak sa neukáže, blokuje ju systém (macOS: Nastavenia → Hlásenia).
    async testNotification(): Promise<void> {
      const ok = await showSystemNotification('VPWA Chat', {
        body: 'Notifikácie fungujú',
        tag: 'vpwa-test',
      });
      if (!ok) Notify.create({ type: 'negative', message: 'Notifikáciu sa nepodarilo zobraziť' });
    },
  },
});
</script>

<style scoped>
.user-menu {
  flex: 1;
  min-width: 0;
  padding: 4px 6px;
  border-radius: 8px;
  color: var(--text);
}
.user-menu :deep(.q-btn__content) {
  flex-wrap: nowrap;
  justify-content: flex-start;
  gap: 10px;
  text-align: left;
}
.user-menu-avatar {
  position: relative;
  flex-shrink: 0;
}
.user-menu-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
}
.user-menu-name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.user-menu-status {
  color: var(--text-subtle);
  font-size: 0.75rem;
}

.user-menu-list {
  min-width: 260px;
}
.user-menu-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 10px 12px;
}
.user-menu-head-text {
  min-width: 0;
}
.user-menu-nick {
  color: var(--text-subtle);
  font-size: 0.8125rem;
}
.user-menu-active {
  background: var(--accent-soft);
  color: var(--text);
}
.user-menu-check {
  color: var(--accent);
}

/* Rovnaká bodka stavu ako v MembersList (okraj vo farbe panelu ju oddelí od avatara). */
.status-dot {
  position: absolute;
  right: -2px;
  bottom: -2px;
  width: 12px;
  height: 12px;
  border: 2px solid var(--sidebar);
  border-radius: 50%;
}
.status-dot--inline {
  position: static;
  display: inline-block;
  border: 0;
}
.status-dot--online {
  background: var(--online);
}
.status-dot--dnd {
  background: var(--dnd);
}
.status-dot--offline {
  background: var(--offline);
}
</style>
