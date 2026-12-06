<!-- Príkazový riadok (UC 3): odoslanie správy alebo príkazu, chyby, nápoveda syntaxe,
     dopĺňanie príkazov a nickov a rozpísaný text pre "X píše…" (UC 11).
     Vlastník: Maksym (B1).
     Príkazy rozpozná utils/commandParser.ts, vykoná utils/commandHandlers.ts (Stanislav). -->
<template>
  <div class="command-line">
    <TypingIndicator />
    <!-- Návrhy (dopĺňanie). mousedown.prevent namiesto click: klik by políčku zobral fokus
     a kurzor by z neho zmizol. role/aria-selected = prístupnosť pre čítačky obrazovky. -->
    <div v-if="suggestions.length" class="command-suggestions">
      <div class="command-suggestions-head" aria-hidden="true">{{ suggestionsTitle }}</div>
      <ul class="command-suggestions-list" role="listbox" aria-label="Návrhy">
        <li
          v-for="(suggestion, index) in suggestions"
          :key="suggestion.key"
          class="command-suggestion"
          :class="{ 'command-suggestion--active': index === activeSuggestion }"
          role="option"
          :aria-selected="index === activeSuggestion"
          @mouseenter="activeSuggestion = index"
          @mousedown.prevent="pickSuggestion(index)"
        >
          <code>{{ suggestion.label }}</code>
          <span v-if="suggestion.description" class="command-suggestion-desc">{{
            suggestion.description
          }}</span>
        </li>
      </ul>
      <div class="command-suggestions-foot" aria-hidden="true">
        <span>↑↓ vybrať</span><span>Tab doplniť</span><span>Enter použiť</span>
      </div>
    </div>

    <!-- Nad políčkom chyba (po Enteri) alebo šedá nápoveda syntaxe (počas písania); chyba má prednosť.
     Rôzne key = Vue ich berie ako dva elementy, inak by sa animácia nespustila. -->
    <Transition name="command-note" mode="out-in">
      <div v-if="error" key="error" class="command-note command-note--error" role="alert">
        <q-icon name="error_outline" size="18px" />
        <span>{{ error }}</span>
      </div>
      <div v-else-if="hint" key="hint" class="command-note command-note--hint">
        <q-icon name="keyboard_command_key" size="16px" />
        <code>{{ hint }}</code>
      </div>
    </Transition>

    <!-- Box príkazového riadka: pole + lišta s nápovedou klávesov a tlačidlom odoslať. -->
    <div class="composer-box" :class="{ 'composer-box--error': error !== null }">
      <!-- v-model = obojsmerné prepojenie s this.text; každý kláves ide cez onKeydown (šípky, Tab, Enter). -->
      <q-input
        v-model="text"
        class="command-input"
        borderless
        :placeholder="placeholder"
        aria-label="Správa alebo príkaz"
        @keydown="onKeydown"
      />

      <div class="composer-toolbar">
        <span class="composer-hint"><kbd>/</kbd> príkazy</span>
        <span class="composer-hint"><kbd>@</kbd> zmienka</span>
        <span class="composer-hint"><kbd>Tab</kbd> doplniť</span>
        <q-space />
        <span class="composer-hint composer-hint--send"><kbd>Enter</kbd> odoslať</span>
        <q-btn
          unelevated
          dense
          icon="arrow_upward"
          class="command-send"
          :class="{ 'command-send--ready': text.trim() !== '' }"
          aria-label="Odoslať"
          :loading="sending"
          @click="submit"
        />
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { mapStores } from 'pinia';
import { useChannelsStore } from '../stores/channels';
import { useMessagesStore } from '../stores/messages';
import { useUsersStore } from '../stores/users';
import { COMMAND_NAMES, commandUsage, parseInput, type CommandName } from '../utils/commandParser';
import { executeCommand } from '../utils/commandHandlers';
import TypingIndicator from './TypingIndicator.vue';

// Jeden návrh v zozname nad políčkom. Je všeobecný (príkaz aj nick): hovorí len, čo ukázať
// a aký bude celý text políčka po výbere, takže výber funguje rovnako pre všetky druhy.
interface Suggestion {
  key: string; // unikátny kľúč pre v-for
  label: string; // čo sa zobrazí v zozname
  text: string; // celý nový obsah políčka po výbere
  description?: string; // krátky popis (len pri príkazoch)
}

// Popisy príkazov v zozname návrhov (len text pre používateľa, správanie je v commandHandlers).
const COMMAND_DESCRIPTIONS: Record<CommandName, string> = {
  join: 'pripojiť sa ku kanálu alebo ho vytvoriť',
  invite: 'pozvať používateľa do kanála',
  revoke: 'odobrať používateľa zo súkromného kanála',
  kick: 'hlasovať za vyhodenie člena',
  cancel: 'opustiť kanál',
  quit: 'zrušiť kanál (len správca)',
  list: 'zobraziť členov kanála',
};

// Najviac 8 návrhov, aby zoznam nezakryl obrazovku.
const MAX_SUGGESTIONS = 8;

export default defineComponent({
  name: 'CommandLine',
  components: { TypingIndicator },

  // Vlastný stav komponentu. "as string | null" – bez toho by TypeScript z null usúdil,
  // že error je vždy null a nedovolil by doň dať text.
  data() {
    return {
      text: '',
      error: null as string | null, // hláška pod políčkom (chyba parsera, servera...)
      sending: false, // práve čakáme na server
      activeSuggestion: 0, // ktorý návrh v zozname je vybraný (šípkami)
    };
  },

  computed: {
    ...mapStores(useChannelsStore, useMessagesStore, useUsersStore),

    // Placeholder pomenuje kanál, kam správa pôjde.
    placeholder(): string {
      const channel = this.channelsStore.activeChannel;
      return channel ? `Správa do #${channel.name}` : 'Napíš /join nazovKanala';
    },

    // parsed.command je len pri známom príkaze, takže pri "/inv" (nedopísané) nápoveda nie je.
    hint(): string | null {
      const parsed = parseInput(this.text);
      return parsed.command ? commandUsage(parsed.command) : null;
    },

    // Návrhy podľa toho, čo práve píšeš; prvý typ, ktorý sedí, vyhráva. [] = zoznam skrytý.
    // Metóda vráti null = "netýka sa ma" (?? skúsi ďalšiu), [] = "týka, ale nič neponúkam" (zastaví sa).
    suggestions(): Suggestion[] {
      const list =
        this.commandNameSuggestions() ??
        this.commandArgSuggestions() ??
        this.mentionSuggestions() ??
        [];
      return list.slice(0, MAX_SUGGESTIONS);
    },

    // Nadpis zoznamu návrhov: príkazy, alebo ľudia (pri @ a argumente príkazu).
    suggestionsTitle(): string {
      return /^\/\S*$/.test(this.text) ? 'Príkazy' : 'Členovia';
    },
  },

  watch: {
    // Pri každom písmene: stará chyba už neplatí, výber návrhov od začiatku a rozpísaný text do store (UC 11).
    text() {
      this.error = null;
      this.activeSuggestion = 0; // nový text = nový zoznam, výber od začiatku
      this.updateDraft();
    },

    // Pri prepnutí kanála už v starom nepíšem, v novom áno (ak je niečo v políčku).
    'channelsStore.activeChannelId'(newId: number | null, oldId: number | null) {
      if (oldId !== null) this.messagesStore.setDraft(oldId, '');
      if (newId !== null) this.updateDraft();
    },
  },

  methods: {
    // "/" + začiatok názvu príkazu, napr. "/in" (regex: lomka a zatiaľ žiadna medzera).
    // Celý dopísaný príkaz vráti [] → zoznam zmizne a Enter ho odošle.
    commandNameSuggestions(): Suggestion[] | null {
      const match = /^\/(\S*)$/.exec(this.text);
      if (!match) return null;

      const typed = (match[1] ?? '').toLowerCase();
      if (COMMAND_NAMES.includes(typed as CommandName)) return []; // dopísaný, Enter odošle

      return COMMAND_NAMES.filter((name) => name.startsWith(typed)).map((name) => ({
        key: name,
        label: commandUsage(name),
        text: `/${name} `,
        description: COMMAND_DESCRIPTIONS[name],
      }));
    },

    // Argument príkazu s nickName: "/invite ja", "/kick ", "/revoke pe".
    // Regex: príkaz (zátvorka 1), medzera, rozpísaný nick (zátvorka 2); "i" = bez ohľadu na veľkosť písmen.
    commandArgSuggestions(): Suggestion[] | null {
      const match = /^\/(invite|revoke|kick)\s+(\S*)$/i.exec(this.text);
      const channelId = this.channelsStore.activeChannelId;
      if (!match || channelId === null) return null;

      const command = (match[1] ?? '').toLowerCase();
      const members = this.channelsStore.membersOf(channelId);
      const myId = this.usersStore.currentUserId;

      // /invite -> ľudia, ktorí v kanáli ešte nie sú; /kick a /revoke -> členovia okrem mňa.
      const candidates =
        command === 'invite'
          ? this.usersStore.users.map((u) => u.id).filter((id) => !members.includes(id))
          : members.filter((id) => id !== myId);

      return this.nickSuggestions(candidates, match[2] ?? '', (nick) => `/${command} ${nick}`);
    },

    // Zmienka na konci textu: "ahoj @ja". (^|\s) = pred @ je začiatok alebo medzera (nie e-mail).
    // before = text pred "@" (-1 je za samotný "@"), ten sa pri výbere zachová.
    mentionSuggestions(): Suggestion[] | null {
      const match = /(^|\s)@([A-Za-z0-9_.-]*)$/.exec(this.text);
      const channelId = this.channelsStore.activeChannelId;
      if (!match || channelId === null) return null;

      const typed = match[2] ?? '';
      const before = this.text.slice(0, this.text.length - typed.length - 1); // text pred "@"
      const myId = this.usersStore.currentUserId;
      const members = this.channelsStore.membersOf(channelId).filter((id) => id !== myId);

      return this.nickSuggestions(members, typed, (nick) => `${before}@${nick} `);
    },

    // Používatelia z `userIds`, ktorých nick začína `typed`, ako návrhy (podľa abecedy).
    // toText = funkcia, ktorá z nicku spraví celý text políčka (každý volajúci iný, napr. "/kick jana").
    // "nick is string" = type guard: po filtri sú v poli už len stringy, nie undefined.
    nickSuggestions(
      userIds: number[],
      typed: string,
      toText: (nick: string) => string,
    ): Suggestion[] {
      const lower = typed.toLowerCase();
      const nicks = userIds
        .map((id) => this.usersStore.userById(id)?.nickName)
        .filter(
          (nick): nick is string => nick !== undefined && nick.toLowerCase().startsWith(lower),
        )
        .sort((a, b) => a.localeCompare(b));

      if (nicks.some((nick) => nick.toLowerCase() === lower)) return []; // dopísaný, Enter odošle
      return nicks.map((nick) => ({ key: nick, label: `@${nick}`, text: toText(nick) }));
    },

    // Klávesy v políčku: šípky/Tab/Enter ovládajú zoznam návrhov, inak Enter odošle.
    onKeydown(event: KeyboardEvent): void {
      if (event.isComposing) return; // písanie diakritiky cez IME, Enter ešte nie je "odoslať"

      const count = this.suggestions.length;
      // Otvorený zoznam návrhov: šípky menia výber, Tab/Enter vyberie. Inak Enter odošle.
      if (count > 0) {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault(); // inak by šípka posunula kurzor v texte
          const step = event.key === 'ArrowDown' ? 1 : -1;
          this.activeSuggestion = (this.activeSuggestion + step + count) % count; // obieha dokola; +count = nie záporné
          return;
        }
        if (event.key === 'Tab' || event.key === 'Enter') {
          event.preventDefault(); // Tab by inak preskočil na ďalší prvok stránky
          this.pickSuggestion(this.activeSuggestion);
          return;
        }
      }

      if (event.key === 'Enter') {
        event.preventDefault();
        void this.submit();
      }
    },

    // Nahradí text políčka vybraným návrhom.
    pickSuggestion(index: number): void {
      const suggestion = this.suggestions[index];
      if (suggestion) this.text = suggestion.text;
    },

    // Enter / tlačidlo Odoslať: parser rozhodne správa vs. príkaz. Chyba sa zobrazí a text zostane
    // (dá sa opraviť); pri úspechu sa políčko vyčistí.
    async submit(): Promise<void> {
      if (this.sending) return; // poistka proti dvojitému Enteru

      const parsed = parseInput(this.text);
      if (!parsed.text) return; // prázdny vstup

      if (parsed.error) {
        this.error = parsed.error;
        return;
      }

      // Príkaz vykoná commandHandlers.ts (Stanislav); vráti null alebo text chyby.
      if (parsed.kind === 'command') {
        const error = await executeCommand(parsed);
        if (error) this.error = error;
        else this.text = '';
        return;
      }

      const channelId = this.channelsStore.activeChannelId;
      if (channelId === null) {
        this.error = 'Najprv vyber kanál';
        return;
      }

      // Obyčajná správa; parsed.text je už bez medzier na okrajoch (trim v parseri).
      this.sending = true;
      try {
        const error = await this.messagesStore.sendMessage(channelId, parsed.text);
        if (error) this.error = error;
        else this.text = '';
      } finally {
        this.sending = false;
      }
    },

    // UC 11: rozpísaná správa je viditeľná ako "X píše…". Príkazy nie (pošle sa prázdny text),
    // tie sú len moje. Po odoslaní je text prázdny, takže "píše…" samo zmizne.
    updateDraft(): void {
      const channelId = this.channelsStore.activeChannelId;
      if (channelId === null) return;

      const isCommand = this.text.trimStart().startsWith('/');
      this.messagesStore.setDraft(channelId, isCommand ? '' : this.text);
    },
  },
});
</script>

<style scoped>
.command-line {
  position: relative;
  padding: 4px 28px 20px;
}

/* Box: biela karta s rámikom; pri písaní zelený rámik + jemná zelená žiara (návrh). */
.composer-box {
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  transition:
    border-color 150ms cubic-bezier(0.25, 1, 0.5, 1),
    box-shadow 150ms cubic-bezier(0.25, 1, 0.5, 1);
}
.composer-box:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 14%, transparent);
}
/* Chyba: červený rámik, aj keď je políčko vo fokuse (pravidlo je až za :focus-within). */
.composer-box--error,
.composer-box--error:focus-within {
  border-color: var(--danger);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--danger) 14%, transparent);
}

.command-input {
  padding: 8px 18px 0;
}
.command-input :deep(.q-field__native) {
  color: var(--text);
  font-size: 0.9375rem;
}
.command-input :deep(.q-field__native::placeholder) {
  color: var(--text-subtle);
  opacity: 1;
}

/* Spodná lišta: nápoveda klávesov vľavo, odoslanie vpravo. */
.composer-toolbar {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 4px 10px 10px 18px;
}
.composer-hint {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--text-muted);
  font-size: 0.8125rem;
  white-space: nowrap;
}
/* Odoslať: zelený zaoblený štvorec so šípkou; kým je pole prázdne, je stlmený. */
.command-send {
  width: 40px;
  height: 40px;
  border-radius: var(--radius-sm);
  background: var(--accent);
  color: var(--on-accent);
  opacity: 0.45;
  transition: opacity 150ms cubic-bezier(0.25, 1, 0.5, 1);
}
.command-send--ready {
  opacity: 1;
}

/* Hláška nad políčkom: chyba (červená) alebo nápoveda syntaxe príkazu (šedá). */
.command-note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  padding: 8px 12px;
  border-radius: var(--radius-sm);
  font-size: 0.8125rem;
}
.command-note--error {
  background: var(--danger-soft);
  color: var(--danger);
  font-weight: 500;
}
.command-note--hint {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text-muted);
}
.command-note code {
  font-family: var(--font-mono);
}

/* Zoznam návrhov: plávajúce menu nad políčkom (nadpis, riadky príkaz + popis, päta). */
.command-suggestions {
  position: absolute;
  bottom: calc(100% - 4px);
  left: 28px;
  z-index: 10;
  width: min(520px, calc(100% - 56px));
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  background: var(--surface);
  box-shadow: var(--shadow-md);
}
.command-suggestions-head {
  padding: 14px 16px 6px;
  color: var(--text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.command-suggestions-list {
  margin: 0;
  padding: 0 6px 6px;
  list-style: none;
}
.command-suggestion {
  display: flex;
  align-items: baseline;
  gap: 10px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  color: var(--text);
  font-size: 0.875rem;
  cursor: pointer;
}
.command-suggestion--active {
  background: var(--accent-soft);
}
.command-suggestion code {
  font-family: var(--font-mono);
  font-weight: 700;
  white-space: nowrap;
}
.command-suggestion--active code {
  color: var(--accent-soft-text);
}
.command-suggestion-desc {
  overflow: hidden;
  color: var(--text-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.command-suggestions-foot {
  display: flex;
  gap: 16px;
  padding: 10px 16px 12px;
  border-top: 1px solid var(--border);
  color: var(--text-muted);
  font-size: 0.75rem;
}

/* Animácia objavenia/zmiznutia hlášky (<Transition name="command-note">).
   https://vuejs.org/guide/built-ins/transition.html */
.command-note-enter-active,
.command-note-leave-active {
  transition:
    opacity 150ms ease,
    transform 150ms ease;
}
.command-note-enter-from,
.command-note-leave-to {
  opacity: 0;
  transform: translateY(4px);
}

/* Tlačidlo odoslania sa nikdy nezmenší ani ho lišta nevytlačí z rámika. */
.command-send {
  flex-shrink: 0;
}
/* Telefón (návrh "Chat – mobil"): jedna zaoblená pilulka, pole a okrúhle tlačidlo v rade,
   bez nápovedy klávesov (nie je tam fyzická klávesnica). */
@media (max-width: 599px) {
  .command-line {
    padding: 4px 12px 12px;
  }
  .composer-box {
    display: flex;
    align-items: center;
    border-radius: 999px;
  }
  .command-input {
    flex: 1;
    min-width: 0;
    padding: 0 4px 0 20px;
  }
  .composer-toolbar {
    padding: 6px;
  }
  .composer-hint,
  .composer-toolbar .q-space {
    display: none;
  }
  .command-send {
    width: 44px;
    height: 44px;
    border-radius: 50%;
  }
  .command-suggestions {
    left: 12px;
    width: calc(100% - 24px);
  }
  .command-suggestion-desc {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .command-note-enter-active,
  .command-note-leave-active {
    transition: none;
  }
}
</style>
