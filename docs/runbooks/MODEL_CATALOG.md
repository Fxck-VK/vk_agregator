# Единый каталог моделей

## Nano Banana 2 Ext через APIMart, 2026-12-27

Режим `dev-smoke` под тем же публичным ID `nano_banana_2` выбирает
`gemini-3.1-flash-image-preview`. При выключенном DEV-режиме используется
проверяемый прежний маршрут. В APIMart отправляется один результат 1K, 2K или 4K.
Загрузка принимает до 14 принадлежащих аккаунту PNG/JPEG по 10 МБ на файл,
со сторонами до 4096 пикселей. Суммарный лимит продукта 140 МБ следует из
этих двух ограничений. [Параметры APIMart](https://docs.apimart.ai/en/api-reference/images/gemini-3.1-flash/generation).

В расчёте используются опубликованные тарифы Ext по разрешениям и запас
на модерацию. У запроса есть отдельный серверный ключ тарифа APIMart.
Повтор с тем же ключом возвращает исходную задачу и цену. [Тариф Nano Banana 2 Ext](https://api.apimart.ai/api/pricing/model?model=gemini-3.1-flash-image-preview)
и [тариф модерации](https://api.apimart.ai/api/pricing/model?model=omni-moderation-latest).
Живое использование референсов и фактическое списание остаются `not_run`.

## Nano Banana 3 с фото, 2026-12-27

Для `nano_banana_3` в чате подготовлен режим `dev-smoke` с поддержкой
до 14 фото PNG/JPEG, до 20 МБ
на файл и 64 МБ суммарно, со сторонами до 4096 пикселей. Фото можно выбрать
кнопкой «Загрузить медиа» или вставить через Ctrl+V. Задача передаёт вложения в
`image_urls` модели `gemini-nano-banana-3` и возвращает один JPEG 1K.
Расчёт цены учитывает число фото и 1120 входных токенов на фото при
`media_resolution=high`. [Параметры APIMart](https://apimart.ai/model/nano-banana-3#nano-banana-3-api-parameters)
и [тариф APIMart](https://api.apimart.ai/api/pricing/model?model=gemini-nano-banana-3).
Локальная проверка прошла через выбор PNG в диалоге файлов и событие вставки
JPEG в браузере. В тесте API цена совпала с ценой задачи. Тест worker проверил
получение вложения из хранилища аккаунта. Тест адаптера подтвердил передачу
обоих форматов в запросе к подставному APIMart. Реальный результат, использование
референса провайдером и фактическое списание с фото остаются `not_run`.

> VK Mini App was retired on 2026-10-23. The website, browser VK ID and VK bot remain. Old Mini App routes, launch-auth and UI examples below are historical only. Current replacement and migration details: [retirement runbook](../../docs/runbooks/VK_MINIAPP_RETIREMENT.md).

## Nano Banana 3 DEV

Проверено 27 декабря 2026 года по московскому времени. Для ручной проверки
на DEV зарегистрирована `nano_banana_3`. Маршрут APIMart `gemini-nano-banana-3`
использует [POST /v1/images/generations](https://docs.apimart.ai/en/api-reference/images/gemini-nano-banana-3/generation)
и опрос задания. В приложении текст ограничен 4 000 символами.
Приложение запрашивает один непрозрачный JPEG 1K,
минимальный уровень рассуждений и проверку контента. В презентациях используется
текстовый запрос. Поиск, маски, прозрачность, SVG и увеличение выключены. Разрешены пропорции 1:1, 4:3, 3:4,
16:9, 9:16, 3:2, 2:3. Статический реестр и допуск production не менялись.

[Тариф APIMart](https://api.apimart.ai/api/pricing/model?model=gemini-nano-banana-3)
предполагает предварительный резерв $0,0336 для 1K и расчёт по токенам после
выполнения. Учитываются входной текст, рассуждения и изображения.
С 27 декабря 2026 года цена текстовой генерации на DEV равна 20 звёздам за кадр.
База расчёта — измеренный расход на один кадр 1K с минимальными рассуждениями.
При курсе 200 звёзд за доллар и множителе 3 получается 17,2068 звезды.
Общее правило округления вверх до пяти даёт 20. Пять кадров стоят 100 звёзд.
Реальное списание APIMart зависит от расхода токенов, поэтому маржа меняется.
Расходы сверх оценки не выставляются пользователю задним числом.

Один согласованный платный тест адаптера на DEV, лимит $3. Получен и
декодирован один JPEG 1344 × 756, 16:9, за 13 секунд. Визуально проверена
сцена с красным марсоходом. [Запись расходов по заданию](https://docs.apimart.ai/en/api-reference/account/request-logs)
показала $0,028678. Остальные пропорции проверены локально без оплаты.
Живой запуск через сайт и полная проверка production не проводились.
Локальный симулятор использует отдельную проекцию DEV из серверного каталога.

## Music lyrics and downloads checked 2026-10-19

Music preparation accepts bounded 128 KiB JSON in the web proxy and Go handler;
other endpoint limits and per-field validation are unchanged. This covers the
existing browser payload's repeated Unicode lyrics/arrangement fields.
The Suno generate adapter uses the documented 5000-character custom prompt
limit and retains 3000 for non-custom prompts. Source checked on this date:
[APIMart Suno generation](https://docs.apimart.ai/ru/api-reference/audios/suno/generation).
Versions, prices, operations and frozen admission contracts are unchanged.

Generated artifact responses include safe filenames with MIME-based extensions
and preserve owner/moderation checks, private caching and Range playback.
Lyria returns [M4A/WAV](https://docs.apimart.ai/ru/api-reference/audios/flow-music/music); filenames reflect those actual formats, without relabeling
them as MP3. Offline checks cover all three Suno versions, Unicode boundary
payloads, replay, oversize/unknown-field rejection and named downloads. Paid
Suno live output remains unverified; no paid agent calls were made.

<a id="contract-corrections-2026-10-03"></a>

## Исправления контрактов 2026-10-03

Операционные ограничения публичной проекции сужены без изменения замороженного
`onboarding/legacy.json` и без повышения статуса допуска. Nano Banana 2/Pro и
GPT Image 2 допускают один результат; GPT Image 2 — максимум 15 референсов
и 256 MiB суммарно. Каталог и frontend показывают этот операционный бюджет;
web API проверяет размеры принадлежащих аккаунту артефактов до чтения объектов,
создания Job и резервирования. Worker сохраняет проверку обработанных данных.
Resolver проверяет это даже при устаревших серверных controls; адаптеры также
отклоняют несовместимые запросы до HTTP. PoYo Nano Banana 2 не получает поле `n`
и не объявляет пропорции отдельной official-семьи.

Seedream 4.5 ограничен 3000 Unicode-символами; Runway Gen-4.5 — 1800;
Seedance Fast — 3–2000. `min_prompt_chars`/`max_prompt_chars` в image/video
controls применяются к обрезанному тексту по Unicode code points; существующие
`max_prompt_bytes` остаются отдельной UTF-8 проверкой. API отклоняет нарушения
до создания Job; frontend использует ту же metadata.
Старый `GET /web/v1/video-models` также отдаёт эти ограничения и
`automatic_resolution`, согласованно с единым каталогом.

PoYo Runway Gen-4.5 не документирует входной `resolution`. Адаптер не отправляет
его; `automatic_resolution=true` скрывает выбор разрешения в UI. Внутренний
default сохраняет существующий тарифный ключ, не гарантирует размер результата;
другой resolution не проходит публичную матрицу вариантов. Worker сохраняет
прежний probe/контейнер/геометрию/размер и список допустимых выходных разрешений.
Mini App также получает `automatic_resolution` и единственный внутренний
default; `estimate` и `jobs` отклоняют другой тариф до расчёта/резервирования.
Адаптер отклоняет старые queued запросы с другим тарифом до provider HTTP;
существующий путь terminal failure освобождает резерв без изменения снимка цены.

Gemini image adapter принимает до 20 MiB на обработанный референс, согласованно
с существующим web upload; это уже, чем документированный API предел 30 MB.
Pending Vidu reference metadata также показывает реализованные PNG/JPEG и
20 MiB. Config не допускает enabled route без соответствующего провайдера
в фактическом наборе worker (`PROVIDER_CHAIN`, `IMAGE_PROVIDER`, `VIDEO_PROVIDER`).

Источники, прочитанные 2026-10-03: [APIMart GPT Image 2](https://docs.apimart.ai/en/api-reference/images/gpt-image-2/generation),
[APIMart Nano Banana Pro](https://docs.apimart.ai/en/api-reference/images/gemini-3-pro/generation),
[PoYo Nano Banana 2](https://docs.poyo.ai/api-manual/image-series/nano-banana-2-new.json),
[Seedream 4.5](https://docs.poyo.ai/api-manual/image-series/seedream-4-5.json),
[Runway Gen-4.5](https://docs.poyo.ai/api-manual/video-series/runway-gen-4-5.json),
[Seedance Fast](https://docs.poyo.ai/api-manual/video-series/seedance-2).
Это офлайн-исправления, не результаты живой генерации. VEO 3.1 exact IDs и
соблюдение native output cap у KIE требуют ручного DEV smoke. Речь остаётся
закрыта до допуска/тарификации; дополнительные Suno операции не включаются.

План и проверки: [hardening](../superpowers/plans/2026-10-03-model-integration-hardening.md).

## Владельцы данных

`internal/service/productcatalog.WorkspaceCatalog` собирает публичную выдачу из
существующего реестра, доступности маршрутов и серверного pricingcatalog.
`GET /web/v1/models` требует web-сессию и возвращает `Cache-Control: no-store`.
В DTO нет провайдерских URL, ключей, внутренних ID или отчётов допуска.

Одна запись содержит публичный ID, название, описание, основной тип, категории,
статус проверки и массив типизированных операций. Категории интерфейса отдельно
от назначения: `popular`, `images`, `text`, `video-audio`, `free`, `study-work`.
Операция содержит входные возможности и один из блоков text/image/video/audio.
Сейчас исполнение сайта поддерживает текст, изображения и видео; аудио не
публикуется как доступная операция без соответствующего runtime.

Публичные настройки описывают доступный путь сайта. Неизвестная возможность
остаётся `support: unknown`, `enabled: false`. Документированная способность
провайдера не включает загрузку файлов на сайте автоматически.
Для непроверенных видеорезультатов `fps` и `audio` равны `null`, а не нулю и
«без звука». Это сведения о выходе; они не включают новый параметр запроса.
Маршруты, требующие референсов или автоматического определения длительности, скрыты до
подключения подходящего серверного пути. Допуск модели описан отдельно в
[Model onboarding](../../docs/runbooks/MODEL_ONBOARDING.md).

## Возможности API и интерфейса

Каждая запись также содержит `capabilities` версии 1 с отдельными профилями
`api` и `application`. Неизвестные лимиты остаются `null`/`unknown`; это не
положительный результат допуска. Профиль приложения ограничен параметрами
данного Web API и оценёнными вариантами. Загрузка референсов и переключатель
звука на сайте пока не подключены. В Mini App используется собственная проекция.

Оба профиля проходят строгий парсер и сохраняются во всех проекциях общего
каталога. Общий `ModelSelector` показывает их внутри раскрытого списка.
Полный инвентарь: [возможности моделей](../../docs/MODEL_CAPABILITIES.md).

## Фронтенд

`model-catalog-cache.ts` — единственный сетевой загрузчик. Одновременные обращения
делят один запрос, успешная выдача хранится в памяти 60 секунд. Ошибка и неверный
контракт не заменяются придуманным списком. Парсер проверяет уникальность ID,
категории, основной тип, значения по умолчанию и наличие цены для вариантов.

Хедер, текущий диалог, новый чат, полный каталог, главная, генератор изображений
и инструменты файлов используют эти данные. Старые image/chat/video loaders
сохранены как чистые проекции. Старые HTTP-маршруты остаются совместимыми для
прежних клиентов; функциональный UI сайта их не запрашивает.

Подборки содержат только ID. В меню максимум пять моделей на категорию;
выбор категории поднимает её блок вверх. Полный каталог показывает все подходящие
модели. Описания поступают с сервера; `descriptionMode` меняет только отображение.
Хедер открывает новый чат, селектор в диалоге меняет модель текущего диалога.

Параметры и цены берутся из выбранной операции: image `price_by_variant`
учитывает качество и соотношение сторон; video `variants` ограничивает сочетания
длительности, разрешения и пропорций. Неподдерживаемые сохранённые настройки
заменяются допустимыми. Расчёт и списание остаются на бэкенде; UI не разрешает
платную операцию сам по себе. Файловые инструменты фильтруют конкретные операции
с включённым приёмом изображения. Их кнопки исполнения пока отключены, поскольку
обработка файла на сайте ещё не подключена.

## Проверки и локальный preview

Из корня репозитория:

```powershell
go run ./scripts/models/check
go run ./scripts/models/preview -check
go test ./internal/service/productcatalog ./internal/adapter/inbound/websession ./internal/service/imagegeneration
```

`go run ./scripts/models/preview` обновляет JSON для локального UI из того же
backend builder. Это офлайн-сценарий с синтетической доступностью маршрутов,
без секретов и запросов к провайдерам. CI проверяет актуальность файла.
Preview включается только в development через `NEIROHUB_LOCAL_WORKSPACE_PREVIEW`.

Frontend suite проверяет один общий запрос, категории, отображение текста,
изображений и видео, значения по умолчанию, цены и отсутствие отдельных записей
моделей/цен в функциональных UI-модулях. Backend-тест
`TestEveryPreviewOptionResolvesWithoutCallingProviders` проверяет каждый
опубликованный вариант через существующий resolver.

## Что не является подтверждением провайдера

43 старые записи сохраняют `legacy-unverified`. Успешные офлайн-проверки каталога
не подтверждают формат файлов, фактические лимиты, качество или успешный платный
результат. По каждой записи составлена [матрица оставшихся проверок](model-onboarding/existing-models-2026-09-14.md).
Платные live-проверки требуют отдельного DEV-контура и лимита расходов согласно
разделу «Реальные проверки» в `docs/runbooks/MODEL_ONBOARDING.md`. Ни preview, ни CI не запускают их.

## Музыка и кандидаты APIMart — 16 сентября 2026

Каталог авторизованного сайта включает семь кандидатов с
`verification: pending-verification`: HappyHorse 1.0/1.1, SkyReels V4 Fast/Std,
Suno V6/V6 Wild/V6 Mini. Все их операции имеют `enabled: false`; обычные
генераторы исключают их из списка доступных моделей. API-возможности описаны
отдельно от возможностей приложения. Неизвестные FPS, звук и выходные лимиты
не заменяются предполагаемыми значениями.

Для новых видеомоделей публичный путь Job пока подготовлен только для генерации
по тексту. Адаптеры также описывают документированные режимы с кадрами,
референсами и редактированием; их загрузка и выбор в приложении ещё не подключены
и не должны включаться вместе с первым допуском text-to-video.

`/app/music` группирует Suno по задачам: создание, обработка выбранного трека,
музыкальные инструменты и собственные голоса/персоны/модели. Сервер описывает
33 действующие операции; устаревший Vox не предлагается. У каждой операции свой
набор входов, цена и поддержка Max/форматов. Один результат может содержать
произвольное количество треков. Номер трека сохраняется из исходного ответа
и не меняется при фильтрации или сортировке.

Собственные персоны и обученные модели выбираются по ID завершённых заданий
владельца (`persona_job_id` / `custom_model_job_id` в корне запроса, взаимно
исключающие). Идентификаторы провайдера разрешает worker. Голос отображается
как результат создания: он не подставляется вместо персоны. Музыкальный результат
открывается после `succeeded`, когда общий жизненный цикл завершил модерацию
и списание; промежуточные `result_ready` и `delivering` продолжают опрос.

HTTP-путь: `POST /web/v1/music-jobs/prepare` с `X-Idempotency-Key`, затем
подтверждение `POST /web/v1/music-jobs/{id}/activate`. История и результаты:
`GET /web/v1/music-jobs`, `GET /web/v1/music-jobs/{id}` и `/result`.
`GET /web/v1/music-artifacts/{id}` отдаёт только разрешённые владельцу байты
и поддерживает Range. Все записи требуют сессию; POST дополнительно требует
CSRF. Цена фиксируется сервером при подготовке, резервируется при подтверждении,
а списывается общим механизмом после обработки результата.

`POST /web/v1/music-inputs` принимает сырые MP3/AAC/WAV; локальная политика —
до 25 MiB и 480 секунд, для upload-cover/upload-extend строго менее 480 секунд.
MIME сверяется с содержимым и ffprobe, видеопоток запрещён. Это ограничение
приложения, а не утверждение о неизвестном лимите провайдера. Загрузка хранится
приватно; в Job передаются ID артефактов, а подписанные URL формируются worker.
Операции остаются закрыты до допуска, даже если инфраструктура загрузки настроена.

Цены кандидатов проверены по публичному APIMart pricing API 2026-09-16:
расчёт учитывает опубликованные Our price (скидку 20%), наценку ×3 и округление
вверх до 5 внутренних кредитов. Например, генерация Suno — 30, Max — 60;
обучение своей модели — 580. Это предварительные серверные котировки, не активные
строки runtime pricing. После подтверждённого допуска требуется опубликовать
точные pricing keys и настроить готовность провайдера; live-себестоимость ещё
не подтверждена.

Документированные ссылки и черновые контракты хранятся в
`providermodels/media_candidate_contracts.go`, текущие кандидаты — в
`providermodels/media_candidates.go`. Они не входят в `legacy.json` и не обходят
`Registry.ValidateOnboarding`. Для запуска нужны реальные проверки и допуск
по MODEL_ONBOARDING, активные bindings/тарифы и обычный DEV smoke. Реальные
проверки в этой доработке не запускались.

Перед выкаткой инфраструктуры применить additive migration
`000053_music_prepared_expiry`: она добавляет индексы истечения подтверждения
музыкальных заданий, не меняя пользовательские данные. API и worker используют
существующие `FFPROBE_PATH`, S3 и `PROVIDER_REFERENCE_BASE_URL` /
`PROVIDER_REFERENCE_SIGNING_KEY`; значения секретов здесь не фиксируются.

## Видео, изображение, музыка и речь — 20 сентября 2026

К семи кандидатам добавлены Wan 3.0 Video, Vidu Q3 Pro, Imagen 4.0,
Lyria 3.5, GPT-4o Mini TTS и Whisper-1. Все шесть сохраняют
`pending-verification` и отключённые операции; активный реестр и замороженный
legacy baseline не расширены. Официальные источники и черновые контракты
описаны в `providermodels/next_media_candidates.go`. Live-проверки не выполнены.

Первый публичный сценарий Wan/Vidu — видео по тексту с фиксированной
длительностью. Нативный адаптер также проверяет начальный/конечный кадры,
но загрузка кадров в этих публичных маршрутах пока не подключена. Imagen
создаёт одно изображение по тексту; значения 1K/2K/4K не объявляются без
подтверждённых размеров результата.

Предварительные цены проверены по публичному APIMart pricing API 2026-09-20,
с учётом опубликованной скидки 20%. Розничные котировки используют ×3 и
округление вверх до 5 кредитов; один внутренний кредит соответствует $0.005.

| Модель | Себестоимость | Пример розничной котировки |
| --- | --- | --- |
| Wan 3.0 | 480p $0.03288/с; 720p $0.065752/с; 1080p $0.131504/с | 5 с, 720p: 200 кредитов |
| Vidu Q3 Pro | 540p $0.056/с; 720p $0.12/с; 1080p $0.128/с | 5 с, 720p: 360 кредитов |
| Imagen 4.0 | $0.04 за изображение | 25 кредитов |
| Lyria 3.5 | $0.06 за генерацию | 40 кредитов |

У Lyria в `/app/music` есть только создание музыки: описание, текст песни,
стиль, название и длительность до 240 секунд. Настройки Max, Suno-форматы,
персоны и преобразования треков к Lyria не применяются. Worker использует
`model=flowmusic`, `version=lyria-3.5` и отдельный префикс задачи `flowmusic:`.
Проверка семейства исходного задания не позволяет передать Lyria в Suno.

`/app/speech` разделяет озвучку и распознавание. Начальный контракт приложения:
TTS до 4096 символов, шесть документированных голосов, скорость 0.25–4,
результат WAV; Whisper принимает собственный MP3/WAV до 25 МБ (25 000 000 байт) и 480 секунд
через существующую приватную загрузку `/web/v1/music-inputs`, возвращает текст.
Другие форматы нативного API не включаются автоматически.

Путь речи: `POST /web/v1/speech-jobs/prepare` с `X-Idempotency-Key`, затем
`POST /web/v1/speech-jobs/{id}/activate`; статус и результат доступны через
`GET /web/v1/speech-jobs/{id}` и `/result`. Скачивание:
`GET /web/v1/speech-artifacts/{id}`. Требуются сессия владельца и CSRF для POST.
Операции используют Jobs, резервирование при подтверждении, модерацию,
приватные артефакты и общий ledger. Синхронный ответ провайдера сохраняется
в артефакт до финального checkpoint; неоднозначный исход не вызывает повторную
платную отправку. Байты входного аудио читает только worker.

Для TTS опубликованы $0.48/$1.92 за миллион входных/выходных токенов,
для Whisper — $24/$24. Эти значения не подтверждают перевод аудио в токены
или цену задания. TTS остаётся выключен. Whisper на DEV использует отдельно
согласованное правило розничной цены, описанное ниже; тариф APIMart за минуту
из токенной таблицы не выводится.

Перед выкаткой применить additive migration `000054_speech_prepared_expiry`:
индексы расширяют существующую очистку неподтверждённых заданий на TTS/STT,
пользовательские данные не изменяются. Проверка файлов использует существующие
S3 и `FFPROBE_PATH`. Допуск, реальные случаи и DEV smoke выполняются по
MODEL_ONBOARDING отдельно от офлайн-тестов.

## Whisper DEV fixed minute pricing (2026-10-19)

Официальный [контракт Whisper-1](https://docs.apimart.ai/ru/api-reference/audios/whisper-1)
и [публичный тариф](https://api.apimart.ai/api/pricing/model?model=whisper-1)
проверены 2026-10-19. `POST /v1/audio/transcriptions` принимает multipart audio;
нативные форматы и параметры сохранены в датированном черновике. Приложение
включает только собственные проверенные MP3/WAV до 25 000 000 байт и 480 секунд,
формат ответа `json`, автоматический язык или ISO 639-1. На сайте доступны RU/EN.

Пользователь явно установил временную розничную цену **25 кредитов за каждую
начатую минуту**, максимум 200 за 8 минут, только для ручного DEV smoke.
`dev_whisper_fixed_minute_v1` выражен в `internal_credit_micros` с множителем 1;
это правило сайта, не себестоимость APIMart. Сервер берёт длительность из
принадлежащего аккаунту артефакта после ffprobe, округляет вверх до минуты и
сохраняет длительность и неизменяемую котировку в Job. Подтверждение и worker
повторно проверяют вход; клиентские цена и длительность отвергаются.

Провайдерская себестоимость неизвестна (`CostEstimate.Unknown=true`), а не равна
нулю: неизвестная оценка не считается выгодной бесплатной альтернативой и не
проходит ограничение стоимости видео. `/app/speech` показывает цену из каталога
и открывает доступную модель Whisper. Резервирование, capture/release, CSRF,
владение, модерация и защита синхронного submit от повтора сохранены.

В отдельно разрешённом единственном платном тесте синтетического WAV длительностью
7,57 с адаптер вернул HTTP 200 и непустой текст в `verbose_json`. Журнал APIMart
показал 133 входные единицы, 0 выходных и $0,003192. Формула единиц по длительности
не установлена; выводить из этого образца универсальный поминутный тариф нельзя.
Live-проверки продуктового `json`, MP3 и полного пользовательского задания не
объявлены выполненными. Статический/production допуск и approved-контракты
не меняются. Отключение: `FEATURE_DEV_MODEL_SMOKE_ENABLED=false` в API и worker
или откат DEV-релиза; новых env, секретов и миграций нет.

## Nano Banana, Grok Video, Kling 2.6 и Seedance 2.0 — 28 сентября 2026

Подготовлены пять APIMart-кандидатов: `nano_banana`, `grok_imagine_1_5_video`,
`kling_2_6`, `seedance_2_0`, `seedance_2_0_mini`. Точные provider ID и
датированные источники находятся в `providermodels/catalog_expansion.go`.
Статус — `pending-verification`: операции отключены до реальных проверок
и допуска по MODEL_ONBOARDING. Существующий Seedance 2.0 Fast через PoYo
не меняется. Новых env-флагов, секретов или миграций эта подготовка не требует.

Контракты сверены с официальными страницами:
[Nano Banana](https://docs.apimart.ai/ru/api-reference/images/gemini-2.5-flash/generation),
[Grok Video](https://docs.apimart.ai/ru/api-reference/videos/grok-imagine/generation),
[Kling 2.6](https://docs.apimart.ai/ru/api-reference/videos/kling-v2-6/generation),
[Seedance 2.0](https://docs.apimart.ai/ru/api-reference/videos/seedance-2-0/generation).

Публичный сценарий кандидатов — генерация по тексту. Nano Banana: одно
изображение 1K, десять пропорций, промпт до 1000 символов; автоматический
платный `official_fallback` запрещён. Grok: 6–15 с, 480p/720p. Kling:
ровно 5 или 10 с, Std/720p либо Pro/1080p. Seedance Standard: 4–15 с,
480p/720p/1080p/4k; Mini: 4–15 с, 480p/720p. Лимит приложения для
Grok/Mini — 4000 символов; он не объявляется лимитом API. Адаптер Kling
ограничивает промпт 2500 символами, Seedance Standard — 4000.

Возможности вложений API сохранены отдельно: Nano до 14 фото, Grok до 7,
Kling до 2, Seedance до 9 фото и до 3 видео. Публичная загрузка для этих
маршрутов пока выключена. Нативные контракты кадров Kling/Seedance проверяются
офлайн; Seedance передаёт роли через `image_with_roles`. Последний кадр Kling
доступен только в Pro и исключает звук. Публичный переключатель звука закрыт;
Seedance явно отправляет `generate_audio=false`, Kling — `audio=false`,
у Grok недокументированный параметр звука не отправляется.

Котировки получены 2026-09-28 из публичного
[pricing API APIMart](https://api.apimart.ai/api/pricing/model?model=seedance-2.0)
для точных provider ID (Grok: `grok-imagine-1.5-video-ext`). Используется
опубликованная скидка 20%, затем ×3 и округление вверх до 5 кредитов.
Индивидуальная группа API-ключа и фактические списания ещё не проверены.

| Модель | Публичная себестоимость | Котировка приложения |
| --- | --- | --- |
| Nano Banana | $0.0125/изображение | 10 кредитов |
| Grok Video | 480p $0.0102/с; 720p $0.01912/с | 6 с, 720p: 70 кредитов |
| Kling 2.6 | Std $0.0368/с; Pro $0.0625/с; Pro со звуком $0.125/с | 5 с, Std: 115 кредитов |
| Seedance 2.0 | 480p $0.066/с; 720p $0.142/с; 1080p $0.3544/с; 4k $0.722/с | 5 с, 720p: 430 кредитов |
| Seedance 2.0 Mini | 480p $0.01056/с; 720p $0.02288/с | 5 с, 720p: 70 кредитов |

Входные видео Seedance имеют иной тариф и требуют пробированной длительности;
этот путь не включён. Подстановка URL/режима через произвольные параметры
отклоняется до HTTP. Резервирование и долговечное намерение отправки остаются
в worker; повторное получение задания не создаёт новую платную отправку.

Офлайн-проверки: точные тела/endpoint, отрицательные случаи до HTTP, все
каталожные сочетания и их цены, отключённые публичные операции, подготовка
запроса worker и сохранение уникального намерения при потере процесса.
`live-output`, проверка реального списания и обычный DEV smoke не запускались:
нужно отдельное разрешение провайдера, сценариев и бюджета.

## DEV manual smoke (2026-09-28)

An explicitly configured DEV runtime exposes priced media candidates as
`verification: dev-smoke`. This status permits the enabled operation without
claiming completed onboarding. Static preview and production keep candidates
pending. Candidate input restrictions and server quotes remain authoritative.
Speech without bounded billing remains disabled. Scope and rollback:
[DEV runbook](../../docs/runbooks/DEV.md#manual-model-smoke-on-dev).

### Text availability checked 2026-10-21

An authorized DEV website smoke sent one bounded text request to each of the
35 visible text products. Thirty returned the expected short answer. The UI
balance changed from 4,285 to 3,780 credits, matching the 505-credit sum of the
successful products' displayed tariffs. This is a connectivity check, not full
model admission or a claim of general answer quality.

The authenticated APIMart usage log recorded failures before token usage for
these exact routes:

| Public ID | Native ID | Observed upstream result |
| --- | --- | --- |
| `gpt_5_chat_latest` | `gpt-5-chat-latest` | Model not found |
| `deepseek_v3_2` | `deepseek-v3.2` | Model not found |
| `deepseek_v3_2_exp` | `deepseek-v3.2-exp` | Model not found |
| `deepseek_r1_250528` | `deepseek-r1-250528` | HTTP 404, invalid model |
| `deepseek_v3_0324` | `deepseek-v3-0324` | Access denied |

These five definitions remain known draft candidates, but are excluded from
the DEV runtime registry, public enabled choices and worker text allowlist.
Direct selection must fail before creating a paid job. No alternate model or
provider is substituted. Re-enabling requires confirming access to the exact
native ID and repeating authorized live checks; documentation or a price entry
alone does not establish availability.

Official references read on 2026-10-21:
[Chat Completions](https://docs.apimart.ai/ru/api-reference/texts/general/chat-completions-nostream)
and [model metadata](https://docs.apimart.ai/ru/api-reference/texts/models/list).
The latter documents that model visibility depends on the API key's model
restrictions and assigned group. No account, credential, prompt or raw provider
response is retained in this record.

## Image candidates checked 2026-09-30

Five additional APIMart image candidates use the same DEV manual smoke gate:
[Seedream 5.0 Flash](https://docs.apimart.ai/ru/api-reference/images/seedream-5-0-flash/generation),
[Z-Image Turbo](https://docs.apimart.ai/ru/api-reference/images/z-image-turbo/generation),
[FLUX.2 Max and Flex](https://docs.apimart.ai/ru/api-reference/images/flux-2/generation),
[Qwen Image 3.0 Pro](https://docs.apimart.ai/ru/api-reference/images/qwen-image-3.0/generation).
Their exact IDs were present in the authenticated models list on that date.
The schema preflight returned `invalid_schema` for all five; documentation
review does not count as a successful schema or live-output check.

Each application route generates one image from text. API reference limits
and application support are recorded separately; references, arbitrary pixel
dimensions, layers, prompt rewriting and tuning are not enabled. Z-Image has
an 800-character prompt limit; the other four use a conservative application
bound of 4000 characters. FLUX tiers are megapixels, not K resolution aliases.

| Public ID | Output tiers | USD floor per image | Retail credits |
| --- | --- | --- | --- |
| seedream_5_0_flash | 1K / 1.5K / 2K | 0.045 / 0.045 / 0.09 | 30 / 30 / 55 |
| z_image_turbo | 1K / 2K | 0.01 / 0.01 | 10 / 10 |
| flux_2_max | 1MP / 2MP / 3MP / 4MP | 0.056 / 0.08 / 0.104 / 0.128 | 35 / 50 / 65 / 80 |
| flux_2_flex | 1MP / 2MP / 3MP / 4MP | 0.04 / 0.08 / 0.12 / 0.16 | 25 / 50 / 75 / 100 |
| qwen_image_3_pro | 1K / 2K | 0.028572 / 0.057144 | 20 / 35 |

Source: [APIMart pricing](https://apimart.ai/ru/pricing) and
`https://api.apimart.ai/api/pricing/model?model=<exact-native-id>`, checked
2026-09-30. Gold paid prices are rounded up to USD micros, then multiplied
by three and rounded up to five internal credits. Seedream Flash is an explicit
exception: the site reports $0.0137144 without resolution tiers while its docs
report $0.045/$0.09. The provisional floor uses the higher documented tiers;
confirm actual billing before lowering it. Qwen reference charges also differ
between docs and pricing API, so reference inputs remain unavailable.

Offline tests cover all exposed catalog variants, bound pricing snapshots,
wire bodies, unsupported options, durable submission across restarts,
success/failure, moderation and capture/release. Live output, actual account
billing and deployed DEV smoke remain unverified; no paid calls were made.

## Video API adapters checked 2026-09-30

Only the nine generation pages selected by the user establish API facts for
this expansion. Context7, the models API and other documentation were not used.
The existing Wan 3.0 and Vidu Q3 Pro adapters were rechecked; Vidu Pro now
accepts the documented seed range `-1..4294967295`. Unknown image formats and
output metadata are not inferred from other models.

| New public ID | Exact provider ID | Sole API source |
| --- | --- | --- |
| flux_3_video | flux-3-video | [FLUX 3 Video](https://docs.apimart.ai/ru/api-reference/videos/flux-3-video/generation) |
| pixverse_v6 | pixverse-v6 | [PixVerse v6](https://docs.apimart.ai/ru/api-reference/videos/pixverse-v6/generation) |
| vidu_q3 | viduq3 | [Vidu Q3](https://docs.apimart.ai/ru/api-reference/videos/vidu-q3/generation) |
| vidu_q3_mix | viduq3-mix | [Vidu Q3 Mix](https://docs.apimart.ai/ru/api-reference/videos/vidu-q3/generation) |
| vidu_q3_turbo | viduq3-turbo | [Vidu Q3 Pro/Turbo](https://docs.apimart.ai/ru/api-reference/videos/vidu-q3-pro/generation) |
| kling_video_o1 | kling-video-o1 | [Kling Video O1](https://docs.apimart.ai/ru/api-reference/videos/kling-video-o1/generation) |
| minimax_h3_max | MiniMax-H3-Max | [MiniMax H3 Max](https://docs.apimart.ai/ru/api-reference/videos/minimax-h3/max) |
| wan_3_0_prime | wan3.0-video-prime | [Wan 3.0 / Prime](https://docs.apimart.ai/ru/api-reference/videos/wan3.0-video/generation) |
| wan_2_7 | wan2.7 | [Wan 2.7](https://docs.apimart.ai/ru/api-reference/videos/wan2.7/generation) |
| gemini_omni_flash_preview | gemini-omni-flash-preview | [Gemini Omni Flash Preview](https://docs.apimart.ai/ru/api-reference/videos/gemini-omni-flash-preview/generation) |

Adapters submit asynchronously through `/v1/videos/generations` and reuse the
existing task polling, normalization and worker submission boundary. They
validate exact durations, resolutions, aspect ratios, prompt limits and input
combinations before HTTP. FLUX uses `hd/fhd`; Kling O1 uses `mode` without
`resolution`; MiniMax Max omits unsupported audio/mode fields and watermark.
Gemini Preview sends neither duration nor audio: its documented output duration
is automatic (3–10s); 10s in pricing controls is the fixed-quote ceiling,
not an API parameter. Vidu with frames omits `aspect_ratio`; PixVerse
first/last-frame transitions allow only 5/8s.

The draft API contracts describe frames and supported image references. Worker
hydration is prepared for Vidu Standard/Mix's required 1–7 references: exact
job binding, account ownership, input/ready status and JPEG/PNG sanitization
are mandatory. The current application bound is 20 MiB and 4096px per edge,
stricter than the API's 50MB; the adapter also checks >=128px and aspect 1:4..4:1.
Bytes are uploaded through the existing APIMart image transport; generation
receives URLs. Web upload/selection now reuses the owned image transport for
Vidu Standard/Mix only. The composer requires 1–7 ready images; API and worker
revalidate ownership, count, geometry and binding before generation. Routes
are hidden from web execution if artifact storage dependencies are unavailable.
Other new application routes accept text-only input with audio off where a
documented switch exists. Generated sound in MiniMax Max/Gemini has no switch.
Video/audio inputs, continuation, editing and draft/finalization remain closed.
Wan 2.7's contradictory image+audio example does not enable that combination.

### Suno owned-task continuation 2026-10-19

The official [APIMart Suno extend reference](https://docs.apimart.ai/ru/api-reference/audios/suno/extend)
was read on 2026-10-19. `POST /v1/music/generations/extend` accepts the original
task and one-based audio index, `1 <= continue_at < source duration`, and public
versions `v6`, `v6-wild`, `v6-mini`. `custom` defaults true; idea-based continuation
must explicitly send `custom=false` with `gpt_description`. Existing typed music
contracts, native mappings and pricing keys cover this operation.

Only the explicit DEV smoke runtime enables these three owned-task `extend`
routes. Static/frozen admission, approved contracts and production stay unchanged.
The browser passes application Job IDs only. API and worker check ownership,
completed/moderated sources, audio index, compatible model family and time bounds;
provider task IDs are resolved inside the worker. The existing 30-credit quote
(60 with Max) and confirmation/reservation/capture/release lifecycle are reused.
The later same-day studio extension below opens the requested tools on DEV.
Offline tests cover payloads,
source authorization and lifecycle; live continuation and its actual billing
remain unverified until a separately authorized paid test. Earlier generation
smoke does not establish continuation verification.

### Suno studio tools 2026-10-19

The official [overview](https://docs.apimart.ai/ru/api-reference/audios/suno/overview)
and operation references were read on 2026-10-19. Runtime enables only the following
studio routes for Suno V6, Wild and Mini under the existing manual DEV smoke flag.
Static admission, approved contracts and production are unchanged.

| Operation / official reference | Input | Retail credits |
| --- | --- | ---: |
| [lyrics](https://docs.apimart.ai/ru/api-reference/audios/suno/lyrics) | Nonempty topic; Classic/Remi optional | 5 |
| [sounds](https://docs.apimart.ai/ru/api-reference/audios/suno/sounds) | Description; one-shot/loop; optional BPM 1–300 and sharp major/minor key | 10 |
| [cover](https://docs.apimart.ai/ru/api-reference/audios/suno/cover-song) | One owned completed Suno track | 30 / Max 60 |
| [mashup](https://docs.apimart.ai/ru/api-reference/audios/suno/mashup) | Exactly two owned Suno tracks, preserving original indexes | 30 / Max 60 |
| [stems](https://docs.apimart.ai/ru/api-reference/audios/suno/stems) | One owned track; lead_vocal default or another documented stem | 60 |
| [stems_all](https://docs.apimart.ai/ru/api-reference/audios/suno/stems-all) | One owned track; no stem_type/version/Max | 145 |
| [add_vocals](https://docs.apimart.ai/ru/api-reference/audios/suno/add-vocals), [add_instrumental](https://docs.apimart.ai/ru/api-reference/audios/suno/add-instrumental) | Owned **uploadTask** Job; generated sources rejected | 30 / Max 60 each |
| [upload](https://docs.apimart.ai/ru/api-reference/audios/suno/upload) | One owned inspected audio artifact; result may have audio_id without playback URL | 5 |
| [upload_cover](https://docs.apimart.ai/ru/api-reference/audios/suno/upload-cover), [upload_extend](https://docs.apimart.ai/ru/api-reference/audios/suno/upload-extend) | One owned MP3/WAV shorter than 480 seconds; continuation 1 ≤ second < inspected duration | 30 / Max 60 each |
| [upsample_tags](https://docs.apimart.ai/ru/api-reference/audios/suno/upsample-tags) | Nonempty style tags | 5 |

The public [pricing API](https://api.apimart.ai/api/pricing/model?model=suno)
was rechecked on 2026-10-19: effective action prices, 20% discount and Max ×2
are unchanged. Existing site conversion ($0.005 per internal credit, cost ×3,
round up to five) is reused; no inferred minute-based Suno tariff.

Application file policy is MP3/WAV, 25 MiB, at most 480 seconds, stricter than
unspecified provider file-size bounds. Cover/continuation additionally reject
exactly 480 seconds. The API and worker both validate the inspected duration;
clients cannot supply native IDs, private URLs, duration metadata or prices.
The signed Job-bound gateway is active only with valid existing credentials.
Adding vocals/music requires the separately confirmed 5-credit upload step.

Offline coverage: typed request/endpoint mappings; all 14 runnable actions across
three versions through Resolve → owned worker hydration → adapter estimate;
invalid options, source ownership/index/family, uploaded-source requirements,
duration boundaries; server quotes, unchanged ledger lifecycle and output
checkpoint/moderation; catalog and UI preparation without activation.
Commands: focused Go packages, platform music/files tests, and complete DEV
preflight before push. A separately authorized Suno V6 smoke (no Max; at most
$1 provider cost and 500 site credits; one call per each of 13 cases) then ran
8 cases on 2026-10-19: lyrics, sounds, cover, mashup, stems, stems_all,
upsample_tags and extend. Each has one provider task and one successful ledger
capture. APIMart task cost totals $0.5116; captures total 315 credits. Audio
results include 2 sound, 2 cover, 2 mix, 4 stem, 24 full-stem and 2 continuation
tracks. These counts are provider output, not a promised fixed number of files.
Playback of an extracted vocal reached readyState 4 and advanced normally.

The live lyrics response used `result.lyrics[].prompt` instead of documented
`text`; the adapter now falls back to this legacy field and gives nonempty
`text` precedence. A free re-poll of the same completed task verified both text
variants; no second generation or charge was made. The original test Job's
already completed artifact still contains only its pre-fix metadata. MP3 download links now keep the popover active during their native click
action, instead of making the link inert before Chrome handles its download.
Browser verification is recorded separately; source authorization and
byte-serving are unchanged.

Continuation UI clarification (2026-10-21): the existing APIMart
[extend contract](https://docs.apimart.ai/ru/api-reference/audios/suno/extend)
uses literal `prompt` lyrics by default; only explicit `custom=false` uses
`gpt_description` as an idea. The existing
[upload-extend contract](https://docs.apimart.ai/en/api-reference/audios/suno/upload-extend)
always uses custom mode and does not accept `gpt_description`. Both pages were
read on 2026-10-21. The web form now separates these meanings, sends explicit
`auto_lyrics=false` for literal continuation, and requires a chosen time before
preparing a quote. Uploaded recordings can follow the existing separately
confirmed upload then owned-track extend path for ideas. No new provider route,
capability admission, tariff, paid-test result or automatic activation is implied.

The five upload-dependent cases (upload, upload_cover, upload_extend,
add_vocals, add_instrumental) are still **not_run** while manual file selection
is pending. This partial smoke does not verify Wild/Mini transforms, WAV/MP3
live input, all output formats, Max, or production admission. Other native tools
remain pending.

### Video pricing and DEV wiring checked 2026-10-02

After the user's tariff authorization, prices were read from the official
[APIMart pricing UI](https://apimart.ai/ru/pricing) and its public
`https://api.apimart.ai/api/pricing/model?model=<exact-provider-id>` endpoint.
These are pricing evidence only; API facts still come solely from the nine
selected documentation pages. Use Gold paid USD/second (discount already
included), cost ×3, rounded up to 5 internal credits. Do not apply a second
discount or assume Platinum/Diamond membership. Fractional USD micros round up.

| Model | USD/second by resolution | Default | Retail credits |
| --- | --- | --- | ---: |
| FLUX 3 Video | 720p .136; 1080p .232 | 720p, 5s | 410 |
| PixVerse v6 | 360p .016; 540p .024; 720p .032; 1080p .064 | 540p, 5s, no audio | 75 |
| Vidu Q3 Standard | 540p .04; 720p .08; 1080p .10 | 720p, 5s | 240 |
| Vidu Q3 Mix | 720p .10; 1080p .12 | 720p, 5s | 300 |
| Vidu Q3 Turbo | 540p .032; 720p .048; 1080p .056 | 720p, 5s, no audio | 145 |
| Kling Video O1 | 720p .0672; 1080p .0896 | 720p/std, 5s | 205 |
| MiniMax H3 Max | 480p .03768; 768p .05712; 1080p .128 | 768p, 5s | 175 |
| Wan 3.0 Prime | 480p .0514288; 720p .1028568; 1080p .2057144 | 1080p, 5s | 620 |
| Wan 2.7 | 720p .0664; 1080p .1096 | 1080p, 5s | 330 |
| Gemini Omni Flash Preview | 720p .088 | Auto 3–10s, quote for 10s | 530 |

Gemini uses a **fixed retail price of 530 credits**, calculated for the maximum
10-second output. The UI labels the duration automatic and the price fixed;
it never promises a selectable 10-second output. The existing ledger captures
the accepted quote after success; there is no actual-duration price reconciliation.
No duration/audio parameter is sent to Gemini. Other models expose complete
priced duration/resolution combinations with provider defaults selected first.
Unwired native inputs and extra-cost audio modes have no quote and fail closed.

All ten candidates can run with `dev-smoke` status only in the explicitly enabled
DEV contour. Outside it, they stay `pending-verification`. Frozen admission
baselines and approved contracts are unchanged. Unpriced candidates still cannot
receive runtime bindings; empty price maps are accepted only on disabled cards.

Offline tests cover wire payloads, variants, estimates, owned references,
CSRF, invalid input, immutable quotes and recovery without a second paid submit
or charge. Remaining admission work is separately authorized live-output/input
and actual billing verification; `live-output` stays `not_run`. No paid calls
or deployment were performed for this change.
## HappyWan Standard через APIMart

Контракт и тарифы проверены 2026-12-25. Для генерации по тексту идентификатор
провайдера `happywan`, отправка через `POST /v1/videos/generations`, результат
через `GET /v1/tasks/{id}`.
[API APIMart](https://docs.apimart.ai/en/api-reference/videos/happywan/generation)

Маршрут ручной проверки на DEV принимает промпт до 20 000 символов, длительность
от 2 до 45 целых секунд, разрешение 480p, 720p или 1080p и фиксированное
соотношение сторон. Запрос отправляется с `audio: false`. Стоимость берётся
из тарифа генерации без входного видео. Минимальный запуск на 2 секунды в 480p
стоит 55 звёзд по политике Epifera и до $0,10 по публичной цене провайдера.
[Тарифы APIMart](https://apimart.ai/model/happywan)

После пополнения баланса 2026-12-25 один запрос через адаптер Epifera
на ключе DEV завершился успешно. APIMart вернул MP4 (H.264, 854 × 480,
24 кадра/с, 2,042 секунды, без звуковой дорожки). Файл декодирован целиком.
Списание по ключу совпало со стоимостью задачи ($0,085714) и уложилось
в согласованный лимит $0,10. Остальные параметры и запуск через сайт DEV
живым тестом в этом прогоне не проверялись.
