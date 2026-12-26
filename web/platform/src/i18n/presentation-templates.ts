export const templateNames: Record<string, string> = {
  motor: "Инженерное кино", archive: "Живой архив", scent: "Рекламная кампания",
  bauhaus: "Баухаус", blueprint: "Чертёж", organic: "Ботаника", luxury: "Чёрное золото",
  glass: "Лунный свет", editorial: "Редакция", terminal: "Терминал", corporate: "Стратегия",
  pastel: "Пастель", memphis: "Мемфис", brockmann: "Швейцарская сетка", retropixel: "Пиксели",
  academic: "Академия", bubble: "Конфетти", chalk: "Мел и доска", build: "Чистый лист",
  darkneon: "Неон", gradient: "Сумерки", isometric: "Мята", monochrome: "Монохром",
  newspaper: "Газета", nordic: "Север", risograph: "Ризография", takram: "Эвкалипт",
  vaporwave: "Синтвейв", "08-memphis": "Афиша", "09-glass": "Аналитика",
  "10-darkneon": "Ночной город", "11-luxury": "Премьера", "24-blueprint": "Архитектура",
};

export const signatureAssets = {
  motor: "Спорткар", carbon: "Углеволокно", air: "Аэродинамика",
  shell: "Кузов", chassis: "Каркас", battery: "Батарея",
  archive: "Корабль", map: "Морская карта", compass: "Компас", snow: "Ледник", paper: "Фактура бумаги",
  explorer: "Полярник", bell: "Колокол", tent: "Палатка",
  scent: "Флакон на лепестках", pedestal: "Подиум", bottle: "Флакон", drop: "Капля", velvet: "Бордовый фон",
  peel: "Цедра", iris: "Ирис", amber: "Амбра",
};

export const signatureObjectNames = {
  title: "Заголовок", label: "Подпись", comparison: "Сравнение", line: "Линия", mark: "Отметка",
  categories: ["Первое значение", "Второе значение"], metric: "Показатель", value: "Значение",
};

export const templateCopy = {
  label: "Шаблон",
  signature: "Авторские шаблоны",
  standard: "Базовая коллекция",
  sample: "Скачать образец PPTX",
  preparing: "Готовим PPTX…",
  sampleError: "Не удалось собрать образец. Попробуйте ещё раз.",
  about: "В образце четыре редактируемых слайда. Для своей презентации выберите обложку.",
  gallery: "Шаблоны PowerPoint",
  all: "Все шаблоны",
  own: "Из файла",
  open: "Загрузить шаблон",
  loading: "Читаем шаблон…",
  initial: "Базовый",
  reset: "Сбросить шаблон",
  fromTemplate: "Из шаблона",
  close: "Закрыть шаблоны",
  cover: "Обложки",
  inside: "Слайды",
  title: "Дизайн будущего",
  subtitle: "От идеи к проекту",
  points: ["Исследование", "Прототип", "Запуск"],
  hint: "Файлы .pptx и .potx до 20 МБ обрабатываются в браузере бесплатно.",
  scope: "Переносим цвета, шрифт, простые фигуры и расположение блоков. Текст, фото и анимация остаются в исходнике.",
  fail: "Не удалось прочитать оформление. Выберите исправный файл .pptx или .potx без пароля и макросов.",
  tooLarge: "Размер файла превышает 20 МБ.",
  credits: "Шаблоны на основе SlideForge · лицензия MIT",
} as const;

// Fictional design examples. Never insert these sample figures into a user's content.
export const signatureExamples = {
  motor: [
    { title: "Форма скорости", points: [] },
    { title: "Под кузовом", points: ["Кузов", "Каркас", "Батарея"] },
    { title: "Масса кузова", points: ["250 кг", "205 кг", "−18%"] },
    { title: "Воздушный поток", points: [] },
  ],
  archive: [
    { title: "Тайна экспедиции «Север»", points: [] },
    { title: "Последний маршрут", points: ["База", "Пролив", "Лагерь"] },
    { title: "Последний снимок", points: ["14 марта"] },
    { title: "След на льду", points: [] },
  ],
  scent: [
    { title: "После дождя", points: [] },
    { title: "Ноты аромата", points: ["Бергамот", "Ирис", "Амбра"] },
    { title: "Два объёма", points: ["30 мл", "75 мл"] },
    { title: "Одна капля", points: [] },
  ],
};
