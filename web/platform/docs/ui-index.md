# UI: короткий индекс для агента

Сравнение исходных главных после объединения: [варианты лендинга](landing-variants.md).
T01 на `/ru` использует доработанный `landing-variants/third`: нашу вёрстку с фото друга.
Тарифы T01 и кабинета используют один `SubscriptionPlanCards` и прежний CSS
карточек; [контракт подписок](ui-catalog.md#subscription-economy).
Автопродление в окне тарифов следует серверной доступности. Ссылка на условия
находится под карточками, а отмена доступна в профиле.
Основной scrollbar текущей T01 — один чёрный ползунок поверх контента без фоновой полосы и стрелок; общий ScrollArea отслеживает документ, ссылка внизу плавно возвращает наверх;
локальный контракт описан в [вариантах лендинга](landing-variants.md).
Палитра T01 собрана в `third/Palette.module.css`: два графитовых цвета кабинета,
белый, светлый фон, два серых и фиолетовый акцент. Обводки/тени выводятся из них.
Фотографии, затемнения, фирменный градиент и геометрия сохранены;
[палитра и проверка](landing-variants.md#где-хранится-каждая-версия).
Исходный `public-home` сохранён в `/ru/landing-variants/original`, версия друга — отдельно.
Адреса сравнения доступны только локально/защищённому DEV, noindex.
Основная T01 опубликована в каталоге и доступна гостю в DEV и PROD;
поисковая индексация выключена. Правка локальная, без выкладки.
Анимация фраз поверх фонового фото третьей главной: `third/HeroTextAnimation`;
выбор трёх эффектов — в колбе `LocalDevelopmentTools` через `pageChoiceStore` и
общий `ModeSwitchPanel`. [Контракт](landing-variants.md#анимация-текста-первого-экрана).
Секция «Начните с простого» третьего варианта: `third/HomeWorkflow`,
[асимметричная сетка и иллюстрации](landing-variants.md#карточки-рабочего-процесса-третьего-варианта).
Блок инструментов третьего варианта: `third/HomeSuite` — текст и вертикальные
категории слева, фото справа; до1050px — фото сверху, текст под ним, категории
скрыты, вкладки плавно меняют содержимое в стабильной карточке;
внутренний список содержит изображения, видео, аудио и текст, без «Вдохновения»;
фото показаны целиком в собственных пропорциях и загружаются исходными WebP;
[контракт](landing-variants.md#блок-творческих-инструментов-третьего-варианта).
Его верхние вкладки используют общий `ModeSwitchPanel` с плавной тёмной плашкой.
«Почему Epifera?» открывает видео через `LandingDialog presentation="media"`:
крупный плеер на тёмном фоне без шапки, описания и CTA; крестик снаружи.
«Выберите инструмент»: `third/HomeExplore:HomeTools` — адаптивный блок с непрерывной
`ToolsMarquee` на общем `useModelMarquee`, без вкладок категорий, подъём карточки6px;
обе ленты движутся41.8px/s и продолжают движение при наведении мыши;
[контракт](landing-variants.md#карточки-выбора-инструмента-третьего-варианта).
Hero и блок ленты до1050px используют естественную высоту, чтобы высокие узкие
окна не создавали пустые поля от100svh; широкая композиция сохраняет экранную высоту.
Сценарии «От снимка продукта до вирусного феномена»: `third/HomeExplore:HomePossibilities`,
[сетка с полными фотографиями](landing-variants.md#сетка-сценариев-с-полными-фотографиями).
Текст сценариев расположен поверх фото; сетка4/2×2 масштабируется в высоту экрана.
Карточки сценариев статические, без стрелок и переходов.
«Создано воображением»: `third/OriginalsCarousel` — крупная центральная карточка,
соседние по краям, плавное циклическое движение, drag/swipe и точки;
[контракт](landing-variants.md#центральная-карусель-создано-воображением).
Непрерывная лента моделей третьего варианта: `third/ModelsMarquee` (фото при
наведении/касании, движение только автоматическое), [контракт](landing-variants.md#лента-моделей-третьего-варианта).
Карточки моделей ведут через `/app/launch?model=…`: вход гостя сохраняет модель,
проверенная сессия сразу открывает её рабочий интерфейс.

Масштабирование всех 24 публичных типов: [добавление страниц через данные](public-content-authoring.md). Каталог и общий рендерер сохраняют существующие макеты; именованные источники подключаются вторым аргументом `usePublicCopy`.

Статус: активный. Входная точка для задач по интерфейсу `web/platform`.

Подготовка PROD: `ReleaseViewProvider` и `ReleaseReadinessPanel` внутри существующей
колбы `LocalDevelopmentTools`; режим,21функция и24публичные страницы. Серверный
состав, доступ к DEV и правила публикации: [инструкция](../../../docs/RELEASE_SCOPE.md).

Промокоды первого тарифа: существующий `PromoCodeDialog` в профиле и тарифах,
общий `SubscriptionPromotionProvider`, проверенная сумма и обычное продление —
[контракт подписки и промокодов](ui-catalog.md#subscription-economy).

Обязательная проверка вёрстки: **360, 390, 768, 1024, 1440, 1920, 2560 и 3840 CSS px**;
2K — **2560 × 1440**, 4K — **3840 × 2160**. Покрытие страниц, состояния и фиксация
результатов: [правило адаптивной проверки](../AGENTS.md#mandatory-responsive-layout-verification).

Все 24 публичных шаблона `/ru` (прежние `/en` → 308 на русский), словари редакционных данных,
обратный перевод и проверка новых текстов:
[контракт локализации публичных шаблонов](public-template-localization.md).

Юридические ссылки, страницы документов, принятие условий и отдельная рассылка:
[`features/legal`](../src/features/legal/LegalLinks.tsx),
[контракт компонентов](ui-catalog.md#legal-documents),
[runtime и публикация](../../../docs/runbooks/WEB_LEGAL.md).

Публичные `/legal` и `/legal/[slug]` заново оформлены по референсу Magnific №23:
`LegalPageFrame`, `LegalNavigation`, общий `HelpCenterDrawer`, `HelpNavigationLink` с плавной навигацией и серверный `LegalPageContent`.
У них собственные панель иконок, меню документов и область чтения; шапка и подвал
главной здесь не используются. Утверждённый каталог и согласия не меняются.

Тексты и язык интерфейса: [локализация](localization.md). Использовать общий `LocaleProvider`, `useDictionary` / `useMessages`; на сайте включён только `ru`, `LanguageSwitcher` скрыт. Не добавлять прямые импорты `ru` и надписи вне словарей.

Источник бренда сайта и писем — [branding/brand.json](../branding/brand.json); [config/brand.ts](../src/config/brand.ts) экспортирует его настройки: `brandName`, `brandLogoPath`, `brandIcons` для вкладки и устройств. Основной логотип выводит общий [BrandLogo](../src/components/brand/BrandLogo/BrandLogo.tsx), включая боковую панель, публичную шапку и подвалы; фирменный чат использует тот же путь. Фирменное начертание — общий [BrandName / BrandText](../src/components/brand/BrandName/BrandName.tsx), SVG-надписи зарегистрированы в `branding/brand.json` по ключу из имени бренда. Комплект Epifera (знак, надпись и значки вкладки/устройств) получен из SVG, присланного владельцем. Контуры сохранены, точка над i градиентная; цвет букв наследуется от темы. Если для нового имени SVG нет, используется исходный `--font-sans` / Geist. [Границы настройки](localization.md#общая-система-словарей).

Ссылки: `@/i18n/Link`; переходы и сравнение пути: `@/i18n/navigation`. Они формируют русский адрес, в том числе из прежних `/en` ссылок. `siteLocales` управляет доступными языками. Правила: [языковые адреса](locale-routing.md).

Префикс имён скачиваемых фото и видеопримеров — `brandFilePrefix` из того же `config/brand.ts`; он автоматически вычисляется из `brandName` и отдельно не настраивается.

Найди строку → прочитай указанный раздел → проверь исходник и потребителя → используй или расширь готовое решение. Порядок и обновление записей закреплены в [AGENTS.md](../AGENTS.md#ui-reuse-workflow). Повторно загружать уже прочитанный индекс в одной задаче не нужно, если связанные сведения не изменились.

Архитектура загрузки, кеши, порядок запросов и ограничения: [preloading.md](preloading.md).

Каталог моделей: один серверный Promise для селекторов и адаптеров, восстановление
проверенного неперсонального снимка после гидратации и фоновые обновления без
очистки списка. Замеры identity/models/balance/conversations — только в памяти
локального/DEV-браузера. Обложка ролика /app использует опциональный deferPoster.
Восстановление сессии, тихое обновление чатов и кеш списка между перезагрузками также описаны в этом контракте; cold-error sidebar использует отдельный `StateNotice`, а не `LoadFeedback`.

| Запрос / задача | Готовое решение | Читать точечно |
| --- | --- | --- |
| Главная для гостя, кабинет для вошедшего пользователя | Серверный `loadHomeEntrySession` → временный `/ru/app` только после проверки профиля; `HomeSessionRecovery` восстанавливает сессию без новой вёрстки | [Маршрутизация](locale-routing.md#вход-и-оплата) |
| История покупок, списаний звёзд и денежных возвратов в профиле | `ProfileBillingHistory`: приватный read-only API, проверенные суммы, пагинация и повтор; preview без финансовых примеров | [Вход и безопасность аккаунта](ui-catalog.md#вход-и-безопасность-аккаунта) |
| Личная ссылка, условия реферального бонуса и реальные счётчики | `ProfileReferralProgram` + `ProfileReferralFaq`: проверенная политика API, отзыв бонуса при возврате, preview без реальных данных | [Вход и безопасность аккаунта](ui-catalog.md#вход-и-безопасность-аккаунта) |
| Английская страница автора по референсу 24 | `AuthorLanding` на `/en/blog/author/epifera`: редакционный бренд, 25 существующих материалов, сетка 12/12/1, query-пагинация и поиск всего архива; RU пустой, draft/noindex | [Автор](ui-catalog.md#author-archive-template) |
| Английский шаблон события / проекта по референсу 22 | `EventLanding` на `/en/events/creative-sessions`: концепт, программа, локальный трейлер, обсуждение, блоки встречи, журнал и FAQ; RU пустой, draft/noindex | [Событие / проект](ui-catalog.md#event-and-project-template) |
| Английская страница о компании и контактах по референсу 21 | `AboutLanding` на `/en/company/about-us`: направления работы, сценарии, ценности, модели, FAQ и реальные контакты; RU пустой, draft/noindex | [О компании](ui-catalog.md#about-and-contacts-template) |
| Английская история клиента по референсу 20 | `CustomerStory` на `/en/customers/football-campaign`: attributed CaseStudy, показатели, 4 раздела/YouTube-ссылки, галерея и титры; это reference case Magnific, RU пустой, draft/noindex | [История клиента](ui-catalog.md#customer-story-template) |
| Английская страница для команд по референсу 19 | `BusinessLanding` на `/en/business`: видео/мозаика, 8 сценариев, 5 разделов, trust/capacity, 4 шага и enquiry 2–100 человек; Business planned, RU пустой, draft/noindex | [Для команд](ui-catalog.md#business-template) |
| Английские тарифы по референсу 18 | `PricingLanding` на `/en/pricing`: individual/team, месяц/годовая оценка, capacity selector, сравнение, справка, enquiry brief и 10 FAQ; цены из общего UI-preview, оплаты нет, RU пустой, draft/noindex | [Тарифы](ui-catalog.md#pricing-template) |
| Английская интеграция MCP по референсу 17 | `IntegrationLanding` на `/en/mcp`: 8 клиентов, status/guide, reference video, 5 feature rows, 6 copyable briefs и 11 FAQ; реальный connector пока planned, RU пустой, draft/noindex | [Интеграция](ui-catalog.md#integration-template) |
| Английская карточка материала по референсу 16 | `MaterialDetailPage` на `/en/stock/items/dried-gypsophila/gypsophila-01`: фото/автор, source rights, PNG/WebP, save/share, related carousels и video stills; русский пустой, draft/noindex | [Карточка материала](ui-catalog.md#material-detail) |
| Английская категория материалов по референсу 15 | `MaterialCategoryPage` на `/en/photos/nature`: 50 фото, поиск, фильтры/сортировка, Masonry/Square, страницы 24/24/2, просмотр и скачивание; русский маршрут пустой, обе версии draft/noindex | [Категория материалов](ui-catalog.md#material-category) |
| Английский публичный пример результата по референсу 14 | `PublicExamplePage` на `/en/inspiration/examples/aesthetic-flowers`: изображение, информация об источнике, PNG/WebP, действия, форма вариации и карусели; русский маршрут пустой, обе версии draft/noindex | [Публичный пример](ui-catalog.md#public-example) |
| Английская подборка примеров / промптов по референсу 13 | `ExampleCollection` на `/en/inspiration/cinematic-scenes`: 48 изображений, поиск, меню Use, просмотр и подсказки; сохранение публичного ID на устройстве, поделиться; русский маршрут пустой, обе версии draft/noindex | [Подборка примеров](ui-catalog.md#example-collection) |
| Имя пользователя в меню аккаунта | `AccountControl` → `AccountMenu`: серверный `display_name`, иначе прежняя подпись почты/провайдера; без запросов к VK | [Аккаунт](ui-catalog.md#browser-account) |
| Постоянный ID аккаунта в профиле | `ProfileWorkspace` → `ProfileIdentityCard publicID`: серверный `profile.public_id`, явное копирование и ручное выделение; без подстановки UUID | [Аккаунт](ui-catalog.md#browser-account) |
| Смена светлой, тёмной и системной темы | Только `AccountMenu` в личном кабинете через `ModeSwitchPanel`; в публичных шапках и других местах переключателя нет | [Ограничения](ui-catalog.md#limits) |
| Английская публичная главная по референсу Magnific | `PublicHome` + общие `Landing*`: `/en`, первый экран, вкладки, карточки, FAQ; `/ru` пустая, обе версии draft/noindex | [Публичная главная](ui-catalog.md#marketing-home) |
| Английский обзор AI-инструментов по референсу 02 | `ToolsOverview` на `/en/ai`: восемь категорий, модели, AI-клиенты, сценарии, карточки и центрированный подвал; `/ru/ai` пустая, обе версии draft/noindex | [Обзор инструментов](ui-catalog.md#ai-tools-overview) |
| Английская страница семейства моделей по референсу 04 | `KlingFamily` на `/en/ai/kling`: таблица версий, видео, рекомендации, сравнение, исследование и FAQ; `/ru/ai/kling` пустая, обе версии draft/noindex | [Семейство моделей](ui-catalog.md#model-family) |
| Английская страница отдельной версии модели по референсу 05 | `Kling30Landing` на `/en/ai/kling/kling-3-0`: характеристики, примеры, сценарии и FAQ; русский маршрут пустой, обе версии draft/noindex | [Версия модели](ui-catalog.md#model-version) |
| Английское решение конкретной задачи по референсу 06 | `TattooSolution` на `/en/ai/tattoo-generator`: форма идеи/стиля/места, пять примеров, инструкция и связанные блоки; русский маршрут пустой, обе версии draft/noindex | [Решение задачи](ui-catalog.md#task-solution) |
| Английская страница профессии / отрасли по референсу 07 | `MarketingAudience` на `/en/ai/marketing`: видеофон, фильтры примеров, четыре панели задач, инструкции и каталог инструментов; русский маршрут пустой, обе версии draft/noindex | [Профессия / отрасль](ui-catalog.md#audience-page) |
| Английское сравнение моделей по референсу 08 | `AvatarComparison` на `/en/compare/ai-avatar-models`: светлая редакционная шапка, оглавление, восемь разборов моделей, инструкции, FAQ и обмен ссылкой; русский маршрут пустой, обе версии draft/noindex | [Сравнение](ui-catalog.md#model-comparison) |
| Английская статья по референсу 09 | `ArtPromptsArticle` на `/en/blog/ai-art-prompts`: общий `EditorialPage` со сравнением, пять разделов, три иллюстрации, списки и четыре примера; русский маршрут пустой, обе версии draft/noindex | [Статья и общая редакционная оболочка](ui-catalog.md#editorial-article) |
| Английская последовательность действий / workflow по референсу 12 | `WorkflowLanding` на `/en/workflows/product-campaign`: схема процесса, десять сценариев, пошаговый guide, inputs/outputs, карусель и FAQ. Русский пустой, обе версии draft/noindex | [Workflow](ui-catalog.md#workflow-template) |
| Мастерская презентаций | `TemplatePicker` предлагает три авторских шаблона, 30 базовых оформлений и импорт PowerPoint. `PresentationViewer` показывает раскадровку, заметки и анимацию. В `StoryArt` можно выбрать модель, проверить и изменить промпты, заказать кадр или серию | [Workflow](ui-catalog.md#workflow-template) |
| Английская документация / помощь по референсу 11 | `DocumentationCenter` на `/en/ai/docs` и семи статьях, включая `/en/ai/docs/account-management`: поиск по тексту, дерево, оглавление, шаги, переходы и support; общий `HelpCenterFrame`. Русский пустой, все draft/noindex | [Документация и помощь](ui-catalog.md#documentation-help) |
| Английский курс / урок по референсу 10 | `AcademyCourse` на `/en/academy/courses/epifera-essentials` и 14 маршрутах уроков: семь модулей, поиск, обзор, упражнения и переходы; общий `HelpCenterFrame` с документами. Русский пустой, все draft/noindex | [Курс и учебная оболочка](ui-catalog.md#academy-course) |
| Английская страница генератора изображений по референсу 03 | `ImageGeneratorLanding` на `/en/ai/image-generator`: галерея, четыре режима, модели, сценарии, графики, FAQ; `/ru` пустая, обе версии draft/noindex | [Страница инструмента](ui-catalog.md#image-tool-preview) |
| Вход, регистрация, восстановление, основная и одна резервная почта, замена и сессии | Единственный `/login`: `LoginWindow`/`LoginShowcase`, `CanonicalLogin` (`LoginForm`), `EmailRegistration`, `RecoveryFlow`, `PasswordField`, `VerificationCodeField`, общий `completeSignIn`; `/login-v2` только redirect | [Аккаунт](ui-catalog.md#browser-account) |
| Быстрый повторный вход без отдельного экрана | `CanonicalLogin` → `RememberedProviderButton`: персонализация кнопки провайдера, смена аккаунта в меню стрелки; остальные провайдеры и обычная почта доступны | [Аккаунт](ui-catalog.md#browser-account) |
| Посмотреть последний аккаунт без реальной авторизации | Серверный local preview: `?demo=provider` (Яндекс) или `?demo=vk`; без настроек под формой и реальных запросов | [Локальные сценарии](local-development.md#демонстрация-повторного-входа) |
| Создание пароля и шкала надёжности | `PasswordField` → общий `CredentialField`, глазик/Caps Lock и необязательный `PasswordStrengthMeter` только для нового пароля; регистрационный `PasswordCreationField` — адаптер | [Аккаунт](ui-catalog.md#browser-account) |
| Приглашения на сайт и статистика аккаунта | `ProfileReferralProgram`: код в памяти текущей сессии, независимое обновление `/web/v1/referrals/stats`; `InviteEntry`, общий `Button`/`StateNotice`; бонусы пока выключены | [Аккаунт](ui-catalog.md#browser-account), [контракт приглашений](../../../docs/runbooks/WEB_REFERRALS.md) |
| Фирменная страница 404 с рабочим меню | `NotFoundContent` внутри WorkspaceFrame / GuestWorkspaceFrame; общий Button outline и языковой Link | [404](ui-catalog.md#not-found), [дизайн и проверка](not-found-page-plan.md) |
| Всплывающее окно у кнопки, открыть под/над | `PopoverPanel` | [Панели](ui-catalog.md#panels), [пример 1](ui-catalog-examples.md#example-1) |
| То же оформление окна; позиционирование уже есть | `PopoverSurface` | [Панели](ui-catalog.md#panels) |
| Плавное появление и закрытие всплывающей панели | `PopoverSurface` / `PopoverPanel`: анимация по умолчанию, состояние через isOpen; отключение animated=false | [Движение](ui-catalog.md#icons-motion), [пример подключения](../src/components/ui/PopoverPanel/README.md#анимация-панели) |
| «1-й вариант», подсветить текст/иконку при наведении, ссылка-действие | `itemVariant="action"` + `control`; вне панели — `actionItems` + `control` | [Состояния](ui-catalog.md#states), [пример 1](ui-catalog-examples.md#example-1) |
| «2-й вариант», выбранная кнопка белая с рамкой | `PopoverOption`, `itemVariant="selection"` | [Состояния](ui-catalog.md#states), [пример 2](ui-catalog-examples.md#example-2) |
| «Удалить чат»: серый обычно, красный при наведении | Общий action-стиль + локальное исключение `ConversationRow` | [Состояния](ui-catalog.md#states), [пример 1](ui-catalog-examples.md#example-1) |
| Подтверждение удаления | Общий `ConfirmDialog`: destructive/primary, отмена первой в фокусе, pending/error и возврат фокуса; сценарий владеет текстами и запросом | [Подтверждение действия](ui-catalog.md#confirm-dialog) |
| Тумблер, режимы, тема, только иконки | `ModeSwitchPanel`; `fullWidth` для всей доступной ширины, `iconOnly` для иконок | [Панели](ui-catalog.md#panels), [пример 3](ui-catalog-examples.md#example-3) |
| Раскрывающиеся вопросы и ответы | Общий `FAQ`, `items`; `name` для одного открытого ответа | [FAQ](ui-catalog.md#faq) |
| Кнопка или счётчик внутри поля | `InputControlChip` button/div | [Ввод](ui-catalog.md#input), [радиус и размеры](ui-catalog.md#tokens) |
| Выбор соотношения сторон или разрешения, в том числе в редакторе фото | `ImageAspectRatioSelector`, `ImageQualitySelector`: только доступные 1K/2K/4K без дробных размеров и приписок о качестве; `resolveImageResolution` нормализует исходный выбор и сохраняет реальные коды и цены каталога; в модальном редакторе portalLayer=170 | [Ввод](ui-catalog.md#input), [панели](ui-catalog.md#panels) |
| Кнопка с заливкой / прозрачная кнопка с обводкой | `Button`: `variant="filled"` по умолчанию; `variant="outline"` для прозрачного фона во всех состояниях | [Ввод](ui-catalog.md#input) |
| Гостевой «Войти» в боковой панели и шапке | `WorkspaceLoginAction placement="sidebar" \| "header"`: прозрачный фон, фирменная обводка, радиус 0,5 rem | [Ввод](ui-catalog.md#input) |
| Поле сообщения / запрос генерации / загрузка медиа | `ChatComposer`: внешняя рамка без подсветки при наведении и фокусе; одна строка с текстом по центру при отсутствии дополнительных элементов, развёрнутая компоновка с настройками/вложениями; отправка видна сразу, а её доступность зависит от готовности формы. Только главная скрывает пустую стрелку через hideSubmitWhenEmpty; размеры поля сохраняются. Существующий рост от текста сохранён. `useChatAttachments` / `attachment-policy`: доступность, MIME и лимиты из активной операции каталога; неподключённая загрузка скрыта во всех входах | [Ввод](ui-catalog.md#input), [пример 5](ui-catalog-examples.md#example-5) |
| «Как использовать» в генераторе изображений | `ImageGenerationGuide`: три карточки замысел → параметры → иллюстрация результата; общие CardSurface и MediaImage. Вкладка примеров использует MasonryGrid и общий просмотр вдохновения | [Ввод и инструкция](ui-catalog.md#input) |
| Общий раздел «Аудио» | `Sidebar` показывает «Музыка», «Речь» и «Скачать MP3» по правилам допуска. Кнопка «Вернуться в Epifera» открывает `/app`. Когда музыка и речь закрыты, «Аудио» ведёт на `/app/audio-download` | [Навигация](ui-catalog.md#выбор-готового-решения) |
| Экраны нового чата, «Скачать MP3» и «Речь» | `WorkspaceStartScreen` выравнивает заголовок и форму по центру. В полях используется общая кнопка отправки | [Каталог](ui-catalog.md#выбор-готового-решения) |
| Ожидание MP3 | `AudioDownloadWorkspace`: прошедшее время и плавная линия. Готовый файл скачивается контурной кнопкой в том же блоке | [Каталог](ui-catalog.md#выбор-готового-решения) |
| «Воркфлоу» в боковом меню DEV | `/app/workflows` показывает «Презентации» и «Скачать MP3» через общий `CatalogCard`. Карточки ведут на `/app/presentations` и `/app/audio-download?from=workflows` и сохраняют основное боковое меню | [Навигация](ui-catalog.md#выбор-готового-решения) |
| Масштаб кабинета только на 2K/4K | `AppShell` включает rem-масштаб только при viewport ≥2560 CSS px: 200% на 2560 и 300% на 3840. Ниже 2560 сохраняются исходные размеры. Панели в body наследуют его; публичные страницы и вход сохраняют свой масштаб. Не расширять правило на обычные экраны | [Оболочка](ui-catalog.md#models) |
| Музыкальная workspace-страница / Suno и Lyria | Весь инпут — общий `ChatComposer`: «Стиль» (жанры и свободное описание в одном окне) и «Настройки трека» в leadingControls, оба через PopoverPanel, музыкальная модель в additionalControls, стоимость в note. Рост, прокрутка, раскрытие, фокус и кнопка отправки общие; submitOnEnter=false сохраняет перенос строки. `MusicModelSelector` → общий ModelSelector для музыкальных моделей, рядом с ChatSubmitButton; стоимость под полем; `MusicWorkspaceController` + `MusicWorkspace` + `MusicStudioTools`: создание трека через инпут, всплывающие настройки, раскрывающиеся группы в «Все инструменты», первым пунктом «Из вашего аудио». Карточка операции открывает PopoverPanel с источниками, параметрами и ценой; `MusicTrackCard` для результатов и выбора источника. «Мои треки» в шапке открывает «Мои файлы → Музыка». Продолжение не запускает платную работу автоматически | [Модели](ui-catalog.md#models), [Ввод](ui-catalog.md#input), [загрузка](preloading.md) |
| Музыка в «Моих файлах» / компактный плеер и меню | `MusicFiles` + `MusicTrackCard`; общий кеш с музыкальным экраном | [Каталог](ui-catalog.md#выбор-готового-решения), [кеш](preloading.md) |
| Озвучка текста / распознавание записи | `SpeechWorkspace` в `/app/speech`: ChatComposer для текста, общие ModelSelector и PopoverPanel, загрузка MP3/WAV для распознавания. Подтверждение после серверного расчёта | [Модели](ui-catalog.md#models), [Ввод](ui-catalog.md#input) |
| Проверка готовности генераций при обрыве связи | Общий `startGenerationPolling` в чате, фото, музыке, речи и повторных фото: пауза offline, одна проверка online, прежние интервалы и сохранённые результаты | [Общие состояния](ui-catalog.md#async-states), [загрузка](preloading.md#проверки-генераций-при-потере-сети) |
| Стрелка к концу диалога, скрытая внизу | `ChatScrollToBottom` в `ConversationComposer` | [Ввод](ui-catalog.md#input) |
| Перетаскивание файлов в правую панель | `WorkspaceFileDropZone` + `ChatComposer.attachmentController` | [Вложения](ui-catalog.md#раздельные-возможности-моделей) |
| Превью фото, удаление, прогресс и повтор загрузки | `ChatAttachmentPreview` внутри `ChatComposer`: `ModalCloseButton size="compact"`, `Button variant="outline"` и общий `Tooltip` | [Вложения](ui-catalog.md#раздельные-возможности-моделей) |
| Повторное прикрепление файла | `useChatAttachments`: сравнение содержимого; `ChatAttachmentNotice` на основе `ModalBackdrop` + `Button variant="outline"` | [Вложения](ui-catalog.md#раздельные-возможности-моделей) |
| Сетевой сбой загрузки фото, плашка сверху | `ChatUploadNetworkNotice` → `PopoverSurface` + `ModalCloseButton`; ширина по `InputSurface` | [Вложения](ui-catalog.md#раздельные-возможности-моделей) |
| Стоимость с вложениями и повтор расчёта | `useReferenceQuote` после готовности файлов; `ReferenceQuoteNotice` с `PopoverSurface` и `Button variant="outline"`; неизвестную цену не выводить | [Вложения](ui-catalog.md#раздельные-возможности-моделей) |
| Поверхность отдельного input/search | `InputSurface` + нативное поле | [Ввод](ui-catalog.md#input), [пример 4](ui-catalog-examples.md#example-4) |
| Ползунок, толщина кисти | `RangeSlider` | [Ввод](ui-catalog.md#input), [пример 4](ui-catalog-examples.md#example-4) |
| Выбрать длительность в секундах | `DurationPicker` в новом и открытом чате, настройках трека и эффектах Fade in / Fade out | [Ввод](ui-catalog.md#input) |
| Привычная сетка фото, сохранить пропорции | `MasonryGrid`, непосредственные дети `li`; CSS-колонки | [Сетка и фото](ui-catalog.md#media), [пример 6](ui-catalog-examples.md#example-6) |
| Карточка/просмотр результата в «Моих файлах» | `FileCard` + `FilePreviewDialog`; во вкладке «Все файлы» `FilesGrid` размещает фото и видео в общих колонках; просмотр фото использует оригинал | [Сетка и фото](ui-catalog.md#media), [пример 7](ui-catalog-examples.md#example-7), [хранение превью](preloading.md) |
| Удаление созданного файла из библиотеки и диалога | `ArtifactDeleteButton` + `useArtifactDeletion` и account-scoped `WorkspaceDataCache`: подтверждение, DELETE, скрытие файла/превью и отметка в диалоге; байты очищает backend | [Сетка и фото](ui-catalog.md#media), [контракт удаления](../../../docs/DATA_RETENTION_POLICY.md#explicit-user-file-deletion) |
| Видеорезультаты в «Моих файлах» | `VideoFilePreviewButton` проигрывает превью при наведении. `VideoFilePreviewDialog` на общем `MediaPreviewDialogTemplate` запускает выбранный ролик без звука | [Сетка и фото](ui-catalog.md#media), [загрузка](preloading.md) |
| Выбрать готовое фото для сообщения | `ChatFilePicker` сразу показывает результаты через `MasonryGrid` и `FileCard selectionAction`. Загрузка с устройства открывается кнопкой «Загрузить файл» | [Сетка и фото](ui-catalog.md#media) |
| Фото в ответе слева без подписи, серии веером, просмотр только фото этого чата | `ConversationImageGallery` → `ImageGenerationGrid fan`, FileCard и FilePreviewDialog | [Сетка и фото](ui-catalog.md#media) · [Три фото 9:16 на localhost](http://localhost:7159/ru/app/chat/20000000-0000-4000-8000-000000000030) |
| Лайк или дизлайк ответа в чате | `ConversationMessageActions`: обводка и цвет активной оценки, повторный клик снимает оценку | [Оценка ответа](ui-catalog.md#оценка-ответа) |
| Плеер проморолика, видео в чате и просмотра файлов | `VideoPlayer`: панель по наведению или клавиатурному фокусу, `layout="message"` для чата, `layout="preview"` с `autoPlayMuted` для просмотра файлов | [Состояния медиа](ui-catalog.md#async-states) |
| Ожидание нескольких фото по количеству и формату запроса | `ImageGenerationPlaceholders` → `MediaState`. В чате заглушки и готовые фото используют `ImageGenerationGrid fan` | [Общие состояния](ui-catalog.md#async-states), [пример обычной сетки](http://localhost:7159/ru/app/ui-states#image-generation) |
| Открыть прикреплённое фото из инпута или сообщения без правой панели | `AttachmentPreviewDialog` → `MediaPreviewDialogTemplate` без `infoPanel` | [Сетка и фото](ui-catalog.md#media) |
| Примеры генераций, карточка и галерея примеров | `InspirationExampleCard` + `InspirationExampleDialog`; в просмотре общая кнопка «Копировать промпт» слева вместо служебного заголовка. Только медиа — `InspirationExampleMedia` | [Сетка и фото](ui-catalog.md#media), [пример 6](ui-catalog-examples.md#example-6) |
| Сначала обложка видео, затем ролик в карточке | `MediaVideo poster loading="lazy"`; `InspirationExampleMedia` берёт posterPath примера | [Состояния медиа](ui-catalog.md#async-states) |
| Новый вид медиапросмотра | `MediaPreviewDialogTemplate<T>`, если готовая специализация не подходит | [Сетка и фото](ui-catalog.md#media) |
| Модальное окно / крестик закрытия | `ModalBackdrop` + `ModalCloseButton`; содержимое и фокус у потребителя | [Окна](ui-catalog.md#overlays) |
| Подсказка при наведении | `Tooltip`; при своём позиционировании — `TooltipBubble` | [Подсказки](ui-catalog.md#overlays), [пример 9](ui-catalog-examples.md#example-9) |
| Описание модели в подсказке только у инпута | `ModelSelector descriptionMode="tooltip"`; по умолчанию `inline` | [Модели](ui-catalog.md#models), [пример 8](ui-catalog-examples.md#example-8) |
| Общая прокрутка / scrollbar | `ScrollArea` | [Прокрутка](ui-catalog.md#overlays), [пример 9](ui-catalog-examples.md#example-9) |
| Общая поверхность карточек моделей и музыкальных инструментов | `CardSurface` — общие заливка, обводка, скругления и состояния; `ModelCard` и `MusicToolCard` задают свои размеры, содержимое и действия | [Контракт](ui-catalog.md#модели-оболочки-и-публичная-часть) |
| Выбор нейросети / карточка модели | `WorkspaceModelSelector` слева в общей шапке всех страниц кабинета после входа. Главная кабинета, редактор изображений, «Музыка» и «Речь» синхронизируют активную модель с шапкой через `WorkspaceModelSelection`. В аудиоразделах шапка сохраняет общий каталог, а список в поле показывает модели раздела. Для карточек используются `ModelCard` и `ModelIcon` | [Модели](ui-catalog.md#models), [пример 8](ui-catalog-examples.md#example-8) |
| Назначить иконку модели по ID | `model-icon-registry.ts` → `getModelPresentation` → существующий `ModelIcon`; назначены все модели текущего каталога, версии одной семьи используют общий знак модели или разработчика | [Модели](ui-catalog.md#models), [источники SVG](../public/assets/images/models/README.md) |
| Закрепить значок чата за первой нейросетью | `ConversationRow` → `ModelIcon` по серверному `first_model_id`; смена модели внутри чата значок не меняет | [Иконки](ui-catalog.md#icons-motion) |
| Цвет запасной иконки модели, белых кнопок и QR | Общие переменные в `globals.css`; `ModelIcon` окрашивает SVG через CSS-маску | [Токены](ui-catalog.md#tokens), [модели](ui-catalog.md#models) |
| Единые данные моделей, категорий, возможностей и цен | `GenerationCatalogProvider.initialSource` → общий `loadModelCatalog` → `/web/v1/models`; специализированные загрузчики — проекции, свежий серверный снимок используется без повторного запроса. `GuestWorkspaceFrame` использует `enabled={false}`: без чтения, кеша, фонового обновления и повтора | [Модели](ui-catalog.md#models), [загрузка и кеш](preloading.md), [контракт бэкенда](../../../docs/runbooks/MODEL_CATALOG.md) |
| Лента подборок моделей и умный поиск | `ModelSelector categoryModelIds` → общий `ModeSwitchPanel` при двух и более разделах. Без запроса до пяти моделей в категории. Поиск по переданному каталогу учитывает русский ввод, опечатки, неполные названия и раскладку | [Модели](ui-catalog.md#models), [панели](ui-catalog.md#panels) |
| Модель слева от отправки в начатом диалоге | `ConversationModelSelector` → `ModelSelector variant="composer"`; общий generation-model-catalog и useGenerationControls | [Модели](ui-catalog.md#models) |
| Быстрые кнопки моделей под полем на главной, переключить без перехода | `WorkspaceHero` + `FeaturedModelShortcuts`; один WorkspacePrompt → ChatComposer, сменные ImageGenerationControls; выбор модели не переводит фокус в поле | [Модели](ui-catalog.md#models), [ввод](ui-catalog.md#input) |
| Ширина страницы / публичные блоки | `WorkspacePageFrame`; публичная часть — `PageContainer` и свои компоненты | [Оболочки](ui-catalog.md#models) |
| Купить пакет токенов / вернуться из ЮKassa | `TokenTopUpDialog`, `PaymentStatus`, `PaymentReturn`; серверный каталог и account-native платёж | [Окна](ui-catalog.md#overlays), [billing runbook](../../../docs/runbooks/BILLING.md#web-platform-test-checkout) |
| Купить подписку, увидеть оплаченный срок и отменить продление | `SubscriptionCheckout`, `ProfileSubscriptionCard`; единая политика тарифов, защищённый API подписок и существующий возврат из оплаты | [Подписки](ui-catalog.md#subscription-economy), [billing runbook](../../../docs/runbooks/BILLING.md#subscription-economy-local-implementation-2026-10-27) |
| Цена или баланс со звездой | `CreditAmount` | [Ввод](ui-catalog.md#input) |
| Ожидание, ошибка, пустой список, предзагрузка фото | `LoadingIndicator`, `Skeleton`, `SkeletonGrid`, `StateNotice`, `MediaState`, `RetryAction`; байты медиа — `MediaImage` / `MediaVideo` | [Общие состояния](ui-catalog.md#async-states), [карта 20 мест](shared-async-states.md) |
| Общие цвета, обводка, скругления, анимация | Токены `globals.css`, готовые состояния и движения компонентов | [Токены](ui-catalog.md#tokens), [иконки и движение](ui-catalog.md#icons-motion) |
| Фон страницы или карточки отличается от общей палитры | Страница приложения и её футер — `--color-workspace`; нейтральные карточки и их состояния — `--color-panel`; левая панель — `--color-sidebar` с fallback на `--color-panel`. Проверить вложенные перекрытия | [Роли поверхностей](ui-catalog.md#tokens) |
| Иконка должна менять цвет вместе с текстом | Существующий SVG с `currentColor` или `AssetIcon` | [Иконки](ui-catalog.md#icons-motion) |
| Значок повтора загрузки | `RetryUploadIcon`; кнопка и подсказка задаются отдельно | [Иконки](ui-catalog.md#icons-motion) |
| Проверить загрузку фото и отправку сообщений локально без API | `LocalDevelopmentTools` в режиме `dev:preview`; общие переключатель, кнопки и popover | [Локальные сценарии](local-development.md) |
| Фото и текст сообщения пользователя | `ConversationHistory` и `ConversationInputImages`: миниатюры справа над текстом, просмотр оригинала, ожидание и повтор | [Вложения](ui-catalog.md#chat-attachments) |
| Готового решения нет / похожие реализации расходятся | Сначала проверить ограничения и поискать в коде | [Ограничения](ui-catalog.md#limits) |

Важные границы: `itemVariant` действует на потомков с `control`; 0,5 rem не является радиусом всех компонентов; кнопки анимации/улучшения/удаления фона пока не запускают операции. Удаление файла — отдельное рабочее действие с подтверждением. Полные сигнатуры и исключения открывай только по нужной строке.

Поддержка: индекс хранит маршрут к решению, каталог — его контракт и ограничения, примеры — способ подключения. При изменении решения обновляй эти места по необходимости в той же правке; не превращай индекс в копию каталога или журнал работ. Архивный черновик и JSON не являются обычной точкой входа.
