<!-- Zoznam členov aktívneho kanála (UC 10).
       Vlastník: Stanislav (A6). -->
<template>
  <section aria-label="Členovia">
    <div class="members-head">
      <h2 class="members-title">Členovia</h2>
      <span class="members-count tabular">{{ members.length }}</span>
    </div>

    <!-- Dve skupiny podľa návrhu: dostupní (online, nerušiť) a offline. -->
    <template v-for="group in groups" :key="group.label">
      <div v-if="group.users.length" class="section-label">
        {{ group.label }} · <span class="tabular">{{ group.users.length }}</span>
      </div>
      <q-list>
        <q-item v-for="user in group.users" :key="user.id" class="member-item">
          <q-item-section avatar>
            <!-- obal kvôli bodke stavu: q-avatar orezáva svoj obsah -->
            <div class="member-avatar">
              <q-avatar
                size="36px"
                font-size="13px"
                class="user-avatar"
                :class="{ 'member-avatar--offline': user.status === 'offline' }"
                :style="{ '--hue': avatarHue(user.id) }"
              >
                {{ initials(user.firstName, user.lastName) }}
              </q-avatar>
              <span
                v-if="user.status !== 'offline'"
                class="status-dot"
                :class="'status-dot--' + user.status"
                aria-hidden="true"
              />
            </div>
          </q-item-section>
          <q-item-section>
            <q-item-label class="member-name">
              {{ user.nickName }}
              <span v-if="user.id === adminId" class="member-admin">Správca</span>
            </q-item-label>
            <q-item-label caption class="member-status">{{
              statusLabel(user.status)
            }}</q-item-label>
          </q-item-section>
        </q-item>
      </q-list>
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { mapStores } from 'pinia';
import { useChannelsStore } from '../stores/channels';
import { useUsersStore } from '../stores/users';
import type { User, UserStatus } from '../types/models';
import { avatarHue, initials } from '../utils/avatar';

const STATUS_LABELS: Record<UserStatus, string> = {
  online: 'Online',
  dnd: 'Nerušiť',
  offline: 'Offline',
};

export default defineComponent({
  name: 'MembersList',

  computed: {
    ...mapStores(useChannelsStore, useUsersStore),

    adminId(): number | null {
      return this.channelsStore.activeChannel?.adminId ?? null;
    },

    // Členovia aktívneho kanála: správca navrchu, ostatní podľa abecedy.
    // Do skupín online/offline ich rozdelí groups() nižšie.
    members(): User[] {
      const channelId = this.channelsStore.activeChannelId;
      if (channelId === null) return [];

      return this.channelsStore
        .membersOf(channelId)
        .map((id) => this.usersStore.userById(id))
        .filter((u): u is User => u !== undefined)
        .sort(
          (a, b) =>
            Number(b.id === this.adminId) - Number(a.id === this.adminId) ||
            a.nickName.localeCompare(b.nickName),
        );
    },

    // Rozdelenie do skupín ako v návrhu (ONLINE · n, OFFLINE · n); poradie v skupine ostáva.
    groups(): { label: string; users: User[] }[] {
      return [
        { label: 'Online', users: this.members.filter((u) => u.status !== 'offline') },
        { label: 'Offline', users: this.members.filter((u) => u.status === 'offline') },
      ];
    },
  },

  methods: {
    avatarHue,
    initials,

    statusLabel(status: UserStatus): string {
      return STATUS_LABELS[status];
    },
  },
});
</script>

<style scoped>
.members-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 10px 18px;
}
.members-title {
  margin: 0;
  font-size: 1.0625rem;
  font-weight: 700;
  line-height: 1.3;
  letter-spacing: -0.01em;
}
.members-count {
  color: var(--text-muted);
  font-size: 0.875rem;
}
.section-label {
  padding: 6px 10px 8px;
  color: var(--text-muted);
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.section-label + .q-list {
  margin-bottom: 14px;
}
.member-item {
  min-height: 52px;
  padding: 6px 10px;
  border-radius: var(--radius-sm);
}
.member-item :deep(.q-item__section--avatar) {
  min-width: 48px;
}
.member-avatar {
  position: relative;
}
.member-avatar--offline {
  opacity: 0.85;
}

/* Bodka stavu v rohu avatara; okraj vo farbe panelu ju oddelí od avatara. */
.status-dot {
  position: absolute;
  right: -3px;
  bottom: -3px;
  width: 13px;
  height: 13px;
  border: 2px solid var(--sidebar);
  border-radius: 50%;
}
.status-dot--online {
  background: var(--online);
}
.status-dot--dnd {
  background: var(--dnd);
}
.member-name {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--text);
  font-size: 0.9375rem;
  font-weight: 650;
}
/* Štítok správcu: jemná zelená pilulka. */
.member-admin {
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-soft-text);
  font-size: 0.75rem;
  font-weight: 600;
}
.member-status {
  color: var(--text-muted);
  font-size: 0.8125rem;
}
</style>
