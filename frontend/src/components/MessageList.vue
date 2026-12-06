<!-- Správy aktívneho kanála, najnovšie dole (UC 7): prvé načítanie, infinite scroll,
     zoskupovanie správ, oddeľovače dní a scroll dole pri novej správe.
     Vlastník: Maksym (B2, B1).
     Má vlastný posuvník (nie celé okno), aby sa dalo sledovať, kedy je používateľ pri vrchu. -->
<template>
  <div ref="scroller" class="chat-scroll" @scroll="onScroll">
    <!-- Vue zobrazí prvú platnú vetvu: žiadny kanál → načítava sa → prázdny kanál → zoznam. -->
    <div v-if="!channelsStore.activeChannel" class="empty-state">
      <q-icon name="forum" size="40px" />
      <div class="empty-title">Nie je vybraný žiadny kanál</div>
    </div>

    <div v-else-if="isLoading && !channelMessages.length" class="empty-state">
      <q-spinner size="32px" />
    </div>

    <div v-else-if="loadError && !channelMessages.length" class="empty-state" role="alert">
      <q-icon name="error_outline" size="40px" />
      <div class="load-error-text">{{ loadError }}</div>
      <q-btn flat no-caps color="primary" icon="refresh" label="Skúsiť znova" @click="retryLoad" />
    </div>

    <div v-else-if="!channelMessages.length" class="empty-state">
      <q-icon :name="channelsStore.activeChannel.isPrivate ? 'lock_outline' : 'tag'" size="40px" />
      <div class="empty-title">Zatiaľ žiadne správy</div>
    </div>

    <ol v-else class="message-list" aria-label="Správy">
      <li v-if="isLoading" class="history-status">
        <q-spinner size="24px" />
      </li>

      <li v-else-if="loadError" class="history-error" role="alert">
        <div class="load-error-text">{{ loadError }}</div>
        <q-btn
          flat
          no-caps
          color="primary"
          icon="refresh"
          label="Skúsiť znova"
          @click="retryLoad"
        />
      </li>

      <!-- Začiatok histórie: úvod kanála, ako keď otvoríš nový kanál v Slacku. -->
      <li v-else-if="!hasMore" class="channel-intro">
        <h2 class="channel-intro-title">#{{ channelsStore.activeChannel.name }}</h2>
        <p class="channel-intro-text">
          Toto je začiatok
          {{ channelsStore.activeChannel.isPrivate ? 'súkromného' : 'verejného' }} kanála
          <strong>#{{ channelsStore.activeChannel.name }}</strong
          >. Vytvoril ho <strong>{{ adminNick }}</strong
          >.
          <template v-if="channelsStore.activeChannel.isPrivate">
            Do kanála môžeš pozvať ďalších cez <code>/invite meno</code>.
          </template>
        </p>
      </li>
      <!-- Pre každú správu: voliteľný oddeľovač dňa + samotná správa.
     :key = id (nie index), lebo pri dočítaní starších správ sa indexy posunú. -->
      <template v-for="(message, index) in channelMessages" :key="message.id">
        <li v-if="startsNewDay(index)" class="day-divider">
          <span>{{ dayLabel(message.createdAt) }}</span>
        </li>
        <MessageItem :message="message" :compact="isContinuation(index)" />
      </template>
    </ol>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { mapStores } from 'pinia';
import type { Message } from '../types/models';
import { useChannelsStore } from '../stores/channels';
import { useMessagesStore } from '../stores/messages';
import MessageItem from './MessageItem.vue';
import { useUsersStore } from '../stores/users';

// Správy toho istého autora do 5 minút od seba spojíme do jednej skupiny.
const GROUP_GAP_MS = 5 * 60 * 1000;

// Sú dva dátumy v ten istý kalendárny deň (v miestnom čase)?
function isSameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

// Text oddeľovača dní: "Dnes", "Včera" alebo napr. "piatok 2. októbra".
function dayLabel(createdAt: string): string {
  const date = new Date(createdAt);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (isSameDay(date, today)) return 'Dnes';
  if (isSameDay(date, yesterday)) return 'Včera';
  return date.toLocaleDateString('sk-SK', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default defineComponent({
  name: 'MessageList',
  components: { MessageItem },

  computed: {
    // Zdroj: https://pinia.vuejs.org/cookbook/options-api.html
    ...mapStores(useChannelsStore, useMessagesStore, useUsersStore),

    channelMessages(): Message[] {
      const channelId = this.channelsStore.activeChannelId;
      return channelId === null ? [] : this.messagesStore.messagesByChannel(channelId);
    },

    // Načítava sa práve tento kanál? (=== true, lebo nenačítaný kanál má undefined)
    isLoading(): boolean {
      const channelId = this.channelsStore.activeChannelId;
      return channelId !== null && this.messagesStore.loading[channelId] === true;
    },

    // Nick správcu kanála do úvodu na začiatku histórie.
    adminNick(): string {
      const adminId = this.channelsStore.activeChannel?.adminId;
      return adminId === undefined ? '' : (this.usersStore.userById(adminId)?.nickName ?? '');
    },

    hasMore(): boolean {
      const channelId = this.channelsStore.activeChannelId;
      return channelId !== null && this.messagesStore.hasMoreFor(channelId);
    },

    // id najnovšej načítanej správy; mení sa len keď pribudne správa dole.
    lastMessageId(): number | null {
      return this.channelMessages[this.channelMessages.length - 1]?.id ?? null;
    },

    loadError(): string | null {
      const channelId = this.channelsStore.activeChannelId;
      return channelId === null ? null : this.messagesStore.loadErrorFor(channelId);
    },
  },

  watch: {
    // Prepnutie kanála → načítaj ho (void = na Promise zámerne nečakáme).
    'channelsStore.activeChannelId'() {
      void this.openChannel();
    },

    'messagesStore.sessionVersion'() {
      void this.openChannel();
    },

    // Pribudla správa dole (odoslaná alebo prijatá). Sledujeme id poslednej správy, nie počet –
    // infinite scroll pridáva správy hore a nesmie ma hodiť dole. Moja správa → scroll vždy,
    // cudzia → len ak už som dole (nechcem stratiť miesto v histórii).
    lastMessageId(newId: number | null, oldId: number | null) {
      if (newId === null || oldId === null || newId === oldId) return;

      const last = this.channelMessages[this.channelMessages.length - 1];
      const isMine = last?.authorId === this.usersStore.currentUserId;
      if (isMine || this.isNearBottom()) this.scrollToBottom();
    },
  },

  // Pri prvom zobrazení (watch reaguje až na zmenu kanála, nie na prvý kanál).
  mounted() {
    void this.openChannel();
  },

  methods: {
    async openChannel(): Promise<void> {
      const channelId = this.channelsStore.activeChannelId;
      if (channelId === null) return;

      const version = this.messagesStore.sessionVersion;
      const userId = this.usersStore.currentUserId;

      if (this.messagesStore.messagesByChannel(channelId).length === 0) {
        await this.messagesStore.loadOlder(channelId);
      }

      if (
        channelId !== this.channelsStore.activeChannelId ||
        version !== this.messagesStore.sessionVersion ||
        userId !== this.usersStore.currentUserId ||
        this.loadError
      ) {
        return;
      }

      this.scrollToBottom();
    },

    async retryLoad(): Promise<void> {
      if (this.channelMessages.length === 0) {
        await this.openChannel();
      } else {
        await this.loadOlderKeepingPosition();
      }
    },

    onScroll(): void {
      if (this.isLoading || this.loadError || !this.hasMore) return;

      const scroller = this.$refs.scroller as HTMLElement | undefined;

      if (scroller && scroller.scrollTop < 100) {
        void this.loadOlderKeepingPosition();
      }
    },

    async loadOlderKeepingPosition(): Promise<void> {
      const channelId = this.channelsStore.activeChannelId;
      if (channelId === null || this.isLoading || !this.hasMore) return;

      const scroller = this.$refs.scroller as HTMLElement | undefined;
      if (!scroller) return;

      const version = this.messagesStore.sessionVersion;
      const userId = this.usersStore.currentUserId;
      const heightBefore = scroller.scrollHeight;

      await this.messagesStore.loadOlder(channelId);
      await this.$nextTick();

      if (
        channelId !== this.channelsStore.activeChannelId ||
        version !== this.messagesStore.sessionVersion ||
        userId !== this.usersStore.currentUserId ||
        this.$refs.scroller !== scroller
      ) {
        return;
      }

      scroller.scrollTop += scroller.scrollHeight - heightBefore;
    },

    // Úplne dole (najnovšie správy); až po vykreslení ($nextTick).
    scrollToBottom(): void {
      // Čakáme, kým Vue vykreslí správy nového kanála.
      void this.$nextTick(() => {
        const scroller = this.$refs.scroller as HTMLElement | undefined;
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      });
    },

    // Pokračuje správa na pozícii `index` skupinu predošlej správy?
    // (rovnaký autor, menej ako 5 minút a nie cez polnoc). Rieši to zoznam, nie MessageItem,
    // lebo len zoznam vidí susednú správu.
    isContinuation(index: number): boolean {
      const current = this.channelMessages[index];
      const previous = this.channelMessages[index - 1];
      if (!current || !previous) return false;

      const gap = new Date(current.createdAt).getTime() - new Date(previous.createdAt).getTime();
      return (
        current.authorId === previous.authorId && gap < GROUP_GAP_MS && !this.startsNewDay(index)
      );
    },

    // Funkciu zhora treba pridať do methods, inak ju šablóna nevidí.
    dayLabel,

    // Začína správa na pozícii `index` nový deň? (prvá načítaná správa vždy áno)
    startsNewDay(index: number): boolean {
      const current = this.channelMessages[index];
      const previous = this.channelMessages[index - 1];
      if (!current) return false;
      if (!previous) return true;
      return !isSameDay(new Date(current.createdAt), new Date(previous.createdAt));
    },

    // Je používateľ (skoro) úplne dole? Zvyšok pod oknom = scrollHeight - scrollTop - clientHeight,
    // tolerancia 150 px (na presnú nulu sa pri scrollovaní netrafíš).
    isNearBottom(): boolean {
      const scroller = this.$refs.scroller as HTMLElement | undefined;
      if (!scroller) return true;
      return scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 150;
    },
  },
});
</script>

<style scoped>
.chat-scroll {
  display: flex;
  flex: 1;
  flex-direction: column;
  overflow-y: auto;
  overflow-anchor: none; /* scroll po dočítaní starších správ posúvame sami */
}

.message-list {
  width: 100%;
  /* margin-top: auto odsunie pri málo správach zoznam dole k príkazovému riadku. */
  margin: auto 0 0;
  padding: 32px 0 12px;
  list-style: none;
}

.history-status {
  display: flex;
  justify-content: center;
  padding: 12px 0 4px;
  color: var(--text-subtle);
}

.empty-state {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 6px;
  padding: 24px;
  color: var(--text-subtle);
  text-align: center;
}
.empty-title {
  margin-top: 6px;
  color: var(--text);
  font-size: 1rem;
  font-weight: 650;
}

/* Oddeľovač dní: štítok v strede, čiara naľavo aj napravo. */
.day-divider {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 28px 28px 10px;
  color: var(--text);
  font-size: 0.8125rem;
  font-weight: 600;
}
.day-divider::before,
.day-divider::after {
  content: '';
  flex: 1;
  border-top: 1px solid var(--border);
}
.day-divider span {
  padding: 4px 14px;
  border: 1px solid var(--border);
  border-radius: 999px;
  background: var(--surface);
}

/* Úvod kanála na začiatku histórie: veľký #názov a jedna veta pod ním. */
.channel-intro {
  padding: 8px 28px 12px;
}
.channel-intro-title {
  margin: 0 0 8px;
  font-size: 1.75rem;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: -0.02em;
}
.channel-intro-text {
  max-width: 60ch;
  margin: 0;
  color: var(--text-muted);
  line-height: 1.5;
}
.channel-intro-text strong {
  color: var(--text);
  font-weight: 700;
}
.channel-intro-text code {
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--hover);
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 0.875em;
}

@media (max-width: 599px) {
  .message-list {
    padding: 16px 0 8px;
  }
  .channel-intro {
    padding-right: 16px;
    padding-left: 16px;
  }
  .day-divider {
    margin-right: 16px;
    margin-left: 16px;
  }
}

.history-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 0;
}

.load-error-text {
  max-width: 420px;
  color: var(--danger);
  overflow-wrap: anywhere;
}
</style>
