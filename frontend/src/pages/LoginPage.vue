<!-- Prihlasenie (UC1) Vlastnik: Stanislav (A1) -->

<template>
  <section>
    <h1 class="auth-title">Prihlásenie</h1>
    <p class="auth-subtitle">Prihlás sa a pokračuj v rozhovoroch.</p>

    <!-- lazy-rules: chyby sa ukazu az po opusteni pola, nie po kazdom characteri -> menej requestov. Zdroj: https://v2.quasar.dev/vue-components/input#internal-validation -->

    <q-form @submit="onSubmit" class="q-gutter-md">
      <q-input
        v-model="email"
        label="Email"
        type="email"
        placeholder="meno@stuba.sk"
        autocomplete="email"
        outlined
        lazy-rules
        :rules="[
          (val) => !!val || 'Zadaj email',
          (val) => val.includes('@') || 'Email musí obsahovať @',
        ]"
      />

      <q-input
        v-model="password"
        label="Heslo"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="current-password"
        outlined
        lazy-rules
        :rules="[(val) => !!val || 'Zadaj heslo']"
      >
        <!-- Oko: ukáže/skryje heslo (návrh "Prihlásenie"). -->
        <template #append>
          <q-btn
            flat
            round
            dense
            :icon="showPassword ? 'visibility_off' : 'visibility'"
            :aria-label="showPassword ? 'Skryť heslo' : 'Zobraziť heslo'"
            @click="showPassword = !showPassword"
          />
        </template>
      </q-input>

      <q-btn
        unelevated
        no-caps
        class="auth-submit"
        label="Prihlásiť sa"
        type="submit"
        :loading="loading"
      />
    </q-form>

    <p class="auth-switch">Nemáš účet? <router-link to="/register">Zaregistruj sa</router-link></p>
  </section>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import { useUsersStore } from '../stores/users';

export default defineComponent({
  name: 'LoginPage',

  data() {
    return {
      email: '',
      password: '',
      showPassword: false,
      loading: false, // pocas cakania na server je tlacidlo zablokovane (ziadne dvojklik odoslanie)
    };
  },

  methods: {
    async onSubmit() {
      this.loading = true;
      const error = await useUsersStore().login(this.email, this.password);
      this.loading = false;
      if (error) {
        this.$q.notify({ message: error, color: 'negative', icon: 'error_outline' });
        return;
      }
      this.$q.notify({ message: 'Prihlásený', color: 'positive', icon: 'check_circle' });

      // kanaly nacita a prvy otvori channels store (startSync po prihlaseni)
      void this.$router.push('/');
    },
  },
});
</script>
