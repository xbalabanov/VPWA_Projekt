<template>
  <q-layout view="hHh lpR fFf">
    <q-page-container>
      <!-- Dve polovice (návrh "Prihlásenie"): vľavo tmavozelený pás s logom a ukážkou
           kanálov, vpravo formulár. Na úzkej obrazovke ostane len formulár. -->
      <q-page class="auth-page">
        <aside class="auth-hero side-dark" aria-hidden="true">
          <div class="auth-brand">
            <img :src="logoUrl" class="auth-mark" alt="" width="48" height="48" />
            VPWA Chat
          </div>
          <div class="auth-hero-body">
            <p class="auth-hero-title">Rozhovory tímu<br />v jednom kanáli.</p>
            <ul class="auth-hero-channels">
              <li class="auth-hero-channel auth-hero-channel--active">
                <q-icon name="tag" size="18px" /> general
              </li>
              <li class="auth-hero-channel"><q-icon name="tag" size="18px" /> novinky</li>
              <li class="auth-hero-channel"><q-icon name="lock_outline" size="18px" /> projekt</li>
            </ul>
          </div>
          <div class="auth-hero-foot">FIIT STU · VPWA</div>
        </aside>

        <main class="auth-panel">
          <div class="auth-brand auth-brand--mobile">
            <img :src="logoUrl" class="auth-mark" alt="" width="36" height="36" />
            VPWA Chat
          </div>
          <router-view />
        </main>
      </q-page>
    </q-page-container>
  </q-layout>
</template>

<script lang="ts">
import { defineComponent } from 'vue';
import logoUrl from '../assets/logo.svg';

export default defineComponent({
  name: 'AuthLayout',

  data() {
    return { logoUrl };
  },
});
</script>

<style scoped>
.auth-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  background: var(--bg);
}

/* Ľavá polovica: farby z .side-dark (app.scss). */
.auth-hero {
  display: flex;
  flex-direction: column;
  padding: 64px 76px 56px;
}
.auth-hero-body {
  margin: auto 0;
}
.auth-hero-title {
  margin: 0 0 40px;
  color: var(--text);
  font-size: clamp(2.25rem, 3.6vw, 3.5rem);
  font-weight: 700;
  line-height: 1.12;
  letter-spacing: -0.03em;
}
.auth-hero-channels {
  display: flex;
  max-width: 440px;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.auth-hero-channel {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 20px;
  border-radius: var(--radius);
  background: var(--surface);
  color: var(--text-muted);
  font-size: 1.0625rem;
}
.auth-hero-channel--active {
  background: var(--side-active-bg);
  color: var(--side-active-text);
  font-weight: 600;
}
.auth-hero-foot {
  color: var(--text-subtle);
  font-size: 0.875rem;
}

/* Pravá polovica: formulár bez karty, priamo na pozadí. */
.auth-panel {
  width: 100%;
  max-width: 460px;
  align-self: center;
  justify-self: center;
  padding: 48px 28px;
  color: var(--text);
}
.auth-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  color: var(--text);
  font-size: 1.375rem;
  font-weight: 700;
  letter-spacing: -0.01em;
}
.auth-brand--mobile {
  display: none;
  margin-bottom: 32px;
  font-size: 1.0625rem;
}
/* Logo (src/assets/logo.svg); na tmavom páse jemný svetlý rámik. */
.auth-mark {
  width: 48px;
  height: 48px;
  border-radius: 12px;
  box-shadow: 0 0 0 1px rgb(255 255 255 / 0.14);
}
.auth-brand--mobile .auth-mark {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  box-shadow: none;
}

@media (max-width: 899px) {
  .auth-page {
    grid-template-columns: 1fr;
  }
  .auth-hero {
    display: none;
  }
  .auth-brand--mobile {
    display: flex;
  }
}

/* Spoločné štýly pre LoginPage a RegisterPage (vnorené stránky v tomto layoute). */
.auth-panel :deep(.auth-title) {
  margin: 0 0 10px;
  font-size: 2.5rem;
  font-weight: 700;
  line-height: 1.15;
  letter-spacing: -0.025em;
}
.auth-panel :deep(.auth-subtitle) {
  margin: 0 0 32px;
  color: var(--text-muted);
  font-size: 1.0625rem;
}
/* Polia podľa návrhu: vyššie, radius 12, pri fokuse zelený rámik so žiarou. */
/* Polia majú štandardnú výšku Quasaru (56 px), takže text aj popis sedia v strede a
   zelený rámik pri fokuse je rovnako veľký ako pole. Preto ani registrácia nepoužíva dense. */
.auth-panel :deep(.q-field--outlined .q-field__control) {
  border-radius: var(--radius);
}
.auth-panel :deep(.q-field--outlined.q-field--focused .q-field__control) {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 14%, transparent);
}
.auth-panel :deep(.auth-submit) {
  /* Formulár má q-gutter (okraj vľavo pri každom prvku), so 100 % by tlačidlo
     pretieklo doprava. "stretch" vyplní presne zvyšné miesto. */
  width: -webkit-fill-available;
  width: stretch;
  min-height: 56px;
  margin-top: 24px;
  border-radius: var(--radius);
  font-size: 1rem;
  background: var(--accent);
  color: var(--on-accent);
  font-weight: 600;
}
.auth-panel :deep(.auth-switch) {
  margin: 28px 0 0;
  color: var(--text-muted);
  font-size: 1rem;
  text-align: center;
}
.auth-panel :deep(.auth-switch a) {
  color: var(--accent-soft-text);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.auth-panel :deep(.auth-switch a:hover) {
  color: var(--accent);
}
/* Chrome prefarbí automaticky vyplnené polia (uložený email/heslo) na žlto.
   Prekryjeme to farbou panelu, aby to sedelo aj v tmavom režime.
   Zdroj: https://developer.mozilla.org/en-US/docs/Web/CSS/:autofill */
.auth-panel :deep(input:-webkit-autofill) {
  -webkit-box-shadow: 0 0 0 1000px var(--surface) inset;
  -webkit-text-fill-color: var(--text);
  caret-color: var(--text);
}
</style>
