# План фази 1 — Цифрова папка

Обсяг: SPEC розділи 2, 3, 5 (фаза 1), 6, 8, 10. Нічний режим: план не чекає ОК (див.
`overnight-prompt.md`), рішення, ухвалені самостійно, перелічені в описі PR.

## Структура файлів

```
index.html                 # CSP додається лише у production-збірці (vite-плагін), щоб не ламати HMR
vite.config.ts             # base '/health-app/', vite-plugin-pwa (injectManifest), vitest
src/
  main.tsx
  sw.ts                    # service worker: precache (workbox, вбудовано в збірку) + share_target
  app/  App.tsx, Layout.tsx, BottomNav.tsx, Header.tsx, ErrorBoundary.tsx,
        ProfileProvider.tsx (activeProfileId у settings), ToastProvider.tsx, Onboarding.tsx
  pages/ Home, AddDocument (також редагування), Documents, DocumentView, Settings,
         Biomarkers і DoctorMode — заглушки «з'явиться у наступній версії»
  components/ui/  button, input, textarea, chip, tile, confirm-dialog (нативний <dialog>), field
  components/     DocumentCard, PageViewer (свайп, ‹ ›, зум + − і pinch), BackupBanner,
                  IosInstallHint, ProfileSwitcher, Thumbnail
  db/   schema.ts (Dexie v1 рівно як у SPEC), repositories/{profiles,documents,files,settings}.ts
  domain/ search.ts (нормалізація + пошук), dates.ts (дд.мм.рррр, «N днів тому»),
          backupStatus.ts, institutions.ts (автопідказка), grouping.ts (групи за роками)
  backup/ crypto.ts (PBKDF2 600k → AES-GCM-256, заголовок як AAD), archive.ts (fflate zip),
          format.ts (FHV1 magic + uint32 BE + JSON), backup.ts, restore.ts
  files/  image.ts (стиснення 2000 px, JPEG 0.85, EXIF-орієнтація, EXIF видаляється
          перемальовуванням у canvas), limits.ts (25 МБ)
  pdf/    pdfjs.ts (ліниве завантаження pdf.js, pageCount, мініатюра, рендер сторінки)
  data/   documentKinds.ts (з підказками назв), bodyAreas.ts
  i18n/uk.ts
  pwa/    register.ts, persist.ts (navigator.storage.persist після першого збереження),
          sharedFiles.ts (читання файлів, які поклав SW), ios.ts
public/icons/  192, 512, maskable 512 (згенеровані scripts/make-icons.mjs через Playwright)
tests/
  unit/      search, dates, backupStatus, grouping, format, crypto, archive,
             backup round-trip (fake-indexeddb), неправильний пароль, підроблений заголовок,
             каскадне видалення профілю, схема Dexie
  e2e/       onboarding+профілі, S1 (3 фото → 3 сторінки по порядку, перезавантаження,
             нуль мережевих запитів), S2 (пошук «щит», фільтри), S3 (бекап → очищення →
             відновлення, неправильний пароль), PWA (маніфест, SW, офлайн), віртуалізація 300 документів,
             глобальна перевірка: жодних запитів поза origin
  fixtures/  make-fixtures.mjs + згенеровані вигадані бланки (PNG/PDF)
.github/workflows/ ci.yml, deploy.yml
```

## Схема БД

Dexie версія 1 — точно як у SPEC §3 (усі 7 таблиць одразу). Міграцій у фазі 1 немає.
Назва БД: `medkartka`.

## Ключові рішення

- shadcn/ui CLI потребує мережі й інтерактиву — компоненти написані вручну в стилі shadcn
  (`cva` + `tailwind-merge` + `clsx`), діалоги — нативний `<dialog>` замість Radix (менше залежностей).
- Іконки — `lucide-react` (вбудовуються в бандл), шрифти — системні (жодних CDN).
- Віртуалізація списку — `@tanstack/react-virtual` (window virtualizer), вмикається від 100 документів.
- Базовий розмір шрифту: `html { font-size: 18px × fontScale }`, усі розміри в rem.
- Lighthouse ≥ 12 більше не має категорії PWA: «installable» перевіряється e2e-тестом
  (маніфест, іконки, SW контролює сторінку, офлайн-перезавантаження) + ручна перевірка.
- Share target: SW кладе файли в Cache Storage `shared-files`, редірект на `#/add?shared=1`.
- Редагування документа змінює лише поля (не сторінки) — простіший варіант.
- Відновлення зберігає локальний `apiKey` (його немає в бекапі за SPEC).
