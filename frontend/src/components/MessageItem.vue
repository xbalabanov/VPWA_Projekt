<!-- Jedna správa v zozname (UC 7): avatar, meno, čas a text so zvýraznenými @zmienkami (UC 6).
     Vlastník: Maksym (B2, B3). -->
<template>
  <!-- :class pridá triedu len keď platí podmienka: pokračovanie skupiny, moja správa, zmienka mňa. -->
  <li
    class="message"
    :class="{ 'message--compact': compact, 'message--own': isOwn, 'message--mention': mentionsMe }"
  >
    <!-- Prvá správa skupiny má avatar; --hue je odtieň farby odvodený z id autora (pozri .user-avatar v app.scss). -->
    <q-avatar
      v-if="!compact"
      size="40px"
      font-size="14px"
      class="user-avatar"
      :style="{ '--hue': avatarHue(message.authorId) }"
    >
      {{ authorInitials }}
    </q-avatar>

    <!-- V kompaktnej správe je miesto avatara prázdne, aby text lícoval so skupinou.
         Pri prejdení myšou sa tam ukáže čas. -->
    <time v-else class="message-gutter-time tabular" :datetime="message.createdAt">{{ time }}</time>

    <div class="message-body">
      <div v-if="!compact" class="message-meta">
        <span class="message-author">{{ authorName }}</span>
        <time class="message-time tabular" :datetime="message.createdAt">{{ time }}</time>
      </div>

      <!-- Text po kúskoch (splitMentions): zmienky ako <span>, zvyšok ako text.
     Nie v-html – text píšu iní používatelia, {{ }} ho escapuje (ochrana pred XSS). -->
      <p class="message-text">
        <template v-for="(part, index) in contentParts" :key="index">
          <span
            v-if="part.nickName"
            class="mention"
            :class="{ 'mention--me': isMyNick(part.nickName) }"
            >{{ part.text }}</span
          >
          <template v-else>{{ part.text }}</template>
        </template>
      </p>
    </div>
  </li>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue';
import { mapStores } from 'pinia';
import type { Message, User } from '../types/models';
import { useUsersStore } from '../stores/users';
import { avatarHue, initials } from '../utils/avatar';
import { useMessagesStore } from '../stores/messages';
import { splitMentions, type ContentPart } from '../utils/mentions';

export default defineComponent({
  name: 'MessageItem',

  // Vstupy od rodiča (MessageList); komponent ich len číta, nemení.
  props: {
    // PropType<Message> povie TypeScriptu presný typ objektu (type: Object je len kontrola Vue).
    message: {
      type: Object as PropType<Message>,
      required: true,
    },

    // true = pokračovanie skupiny: bez avatara a mena, len text.
    compact: {
      type: Boolean,
      default: false,
    },
  },

  // computed: Vue si výsledok pamätá a prepočíta ho, len keď sa zmení to, z čoho vznikol
  // (napr. po prihlásení iného používateľa sa samy prepočítajú isOwn a mentionsMe).
  computed: {
    ...mapStores(useUsersStore, useMessagesStore),

    // Autor správy; samostatne, aby sa v store hľadal raz (používajú ho authorName aj authorInitials).
    author(): User | undefined {
      return this.usersStore.userById(this.message.authorId);
    },

    authorName(): string {
      return this.author?.nickName ?? 'Neznámy používateľ';
    },

    authorInitials(): string {
      return this.author ? initials(this.author.firstName, this.author.lastName) : '?';
    },

    // Čas správy po slovensky, napr. "09:41" (2-digit = vždy dve číslice).
    time(): string {
      return new Date(this.message.createdAt).toLocaleTimeString('sk-SK', {
        hour: '2-digit',
        minute: '2-digit',
      });
    },

    // Napísal správu prihlásený používateľ?
    isOwn(): boolean {
      return this.message.authorId === this.usersStore.currentUserId;
    },

    // Je táto správa adresovaná prihlásenému používateľovi? (UC 6)
    mentionsMe(): boolean {
      const myId = this.usersStore.currentUserId;
      return myId !== null && this.messagesStore.isMentioned(this.message.id, myId);
    },

    // Text rozdelený na obyčajný text a zmienky @nickname.
    contentParts(): ContentPart[] {
      return splitMentions(this.message.content);
    },
  },

  methods: {
    // Funkciu z utils treba pridať do methods, inak ju šablóna nevidí.
    avatarHue,

    // Je to zmienka prihláseného používateľa? (bez ohľadu na veľké/malé písmená)
    isMyNick(nickName: string): boolean {
      const me = this.usersStore.currentUser;
      return me !== undefined && me.nickName.toLowerCase() === nickName.toLowerCase();
    },
  },
});
</script>

<style scoped>
/* Správa ide cez celú šírku (bez zaoblenia), aby podklad zmienky vyplnil celý riadok. */
.message {
  display: flex;
  gap: 14px;
  margin-top: 10px;
  padding: 8px 28px 6px;
  transition: background-color 150ms cubic-bezier(0.25, 1, 0.5, 1);
}
.message:hover {
  background: var(--hover);
}
.message-body {
  min-width: 0;
  flex: 1;
}
.message-meta {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.message-author {
  font-size: 0.9375rem;
  font-weight: 700;
}
.message-time {
  color: var(--text-muted);
  font-size: 0.8125rem;
}
.message-text {
  max-width: 72ch;
  margin: 2px 0 0;
  font-size: 0.9375rem;
  line-height: 1.55;
  overflow-wrap: anywhere;
}

/* Pokračovanie skupiny: tesne pod predošlou správou. */
.message--compact {
  margin-top: 0;
  padding-top: 2px;
  padding-bottom: 2px;
}

/* Prázdne miesto namiesto avatara (rovnaká šírka 40px). Čas je skrytý, kým nie je hover. */
.message-gutter-time {
  width: 40px;
  flex-shrink: 0;
  padding-top: 4px;
  color: var(--text-subtle);
  font-size: 0.6875rem;
  text-align: center;
  visibility: hidden;
}
.message:hover .message-gutter-time {
  visibility: visible;
}

/* Moje správy: len veľmi jemné podfarbenie celého riadku. */
.message--own {
  background: color-mix(in srgb, var(--accent-soft) 30%, transparent);
}

/* Zmienka @nickname v texte: zelený štítok (návrh: #E4F1E9 / #1F5C3B). */
.mention {
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent-soft-text);
  font-weight: 600;
}
/* Moja zmienka: rovnaký zelený štítok, len výraznejší (riadok už má teplý podklad). */
.mention--me {
  font-weight: 700;
}

/* Celá správa adresovaná mne (UC 6): teplý podklad cez celý riadok. */
.message--mention {
  background: var(--mention-bg);
}

/* :hover pravidlá sú za základnými, pri rovnakej špecificite vyhrá neskoršie. */
.message--own:hover {
  background: color-mix(in srgb, var(--accent-soft) 60%, transparent);
}
.message--mention:hover {
  background: color-mix(in srgb, var(--mention-bg) 88%, var(--mention-text));
}

@media (max-width: 599px) {
  .message {
    gap: 12px;
    padding-right: 16px;
    padding-left: 16px;
  }
}
</style>
