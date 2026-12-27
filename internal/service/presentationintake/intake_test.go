package presentationintake

import (
	"slices"
	"strings"
	"testing"
)

func TestParseOnlyAcceptsUserEvidenceAndDefaultsCount(t *testing.T) {
	result, err := Parse(`{"topic":"Керамика","slide_count":10,"count_evidence":"10","audience":"инвесторы","purpose":"познакомить с ремеслом","style":"минимализм","key_points":"история и техники","notes":"источник: музейный каталог"}`, []string{
		"Тема: Керамика. Цель — познакомить с ремеслом. Мне позже исполнится 10 лет.",
	})
	if err != nil {
		t.Fatal(err)
	}
	if len(result.Brief.Missing()) != 0 || result.Brief.SlideCount != 5 || result.Brief.Style != "" || result.Brief.Audience != "" || result.Brief.KeyPoints != "" {
		t.Fatalf("unexpected missing fields: %v", result.Brief.Missing())
	}
	if result.Brief.Topic != "Керамика" || result.Brief.Purpose != "познакомить с ремеслом" || result.Brief.Notes != "" {
		t.Fatalf("unexpected brief: %+v", result.Brief)
	}
	if strings.Contains(result.Reply, "?") {
		t.Fatal("optional fields blocked generation")
	}
}

func TestParseCompleteBriefBuildsEditorCompatibleGenerationPrompt(t *testing.T) {
	result, err := Parse(`{"topic":"Керамика","slide_count":5,"count_evidence":"пять слайдов","purpose":"познакомить с ремеслом","audience":"студенты","style":"деловой","key_points":"история и техники","notes":"Опирайся на музейный каталог"}`, []string{
		"Керамика: познакомить с ремеслом. Аудитория — студенты.",
		"Нужно пять слайдов, стиль деловой, тезисы: история и техники. Опирайся на музейный каталог.",
	})
	if err != nil || len(result.Brief.Missing()) != 0 {
		t.Fatalf("expected complete brief, got %+v, %v", result, err)
	}
	prompt := result.Brief.PresentationPrompt()
	for _, want := range []string{
		"Подготовь презентацию на русском языке. Тема: Керамика.\n\nРовно 5 слайдов, включая обложку и вывод. Стиль: деловой.\n\n",
		"Аудитория: студенты.",
		"Цель: познакомить с ремеслом",
		"Ключевые тезисы: история и техники",
		"Опирайся на музейный каталог",
		"Верни только слайды в Markdown.",
	} {
		if !strings.Contains(prompt, want) {
			t.Fatalf("prompt does not contain %q:\n%s", want, prompt)
		}
	}
}

func TestParseDelegationDoesNotInventTopicOrSlideCount(t *testing.T) {
	const response = `{"topic":"Вымышленная тема","slide_count":5,"count_evidence":"5","purpose":"реши сам","audience":"реши сам","style":"реши сам","key_points":"реши сам"}`
	result, err := Parse(response, []string{"Остальное реши сам."})
	if err != nil || !slices.Equal(result.Brief.Missing(), []string{"topic"}) {
		t.Fatalf("expected only explicitly required fields: %+v, %v", result, err)
	}
	if prompt := result.Brief.PresentationPrompt(); prompt != "" {
		t.Fatalf("incomplete brief produced a generation prompt: %s", prompt)
	}
}

func TestParseNeverChoosesBetweenUnresolvedCounts(t *testing.T) {
	const response = `{"slide_count":5,"count_evidence":"5 слайдов"}`
	for _, input := range []string{"Не 5 слайдов, а 8", "Я ещё выбираю: 5 слайдов или 10", "А если пять слайдов?"} {
		result, err := Parse(response, []string{input})
		if err != nil || result.Brief.SlideCount != 0 {
			t.Errorf("%q left an unresolved count: %+v, %v", input, result, err)
		}
	}
	result, err := Parse(`{"slide_count":10,"count_evidence":"10"}`, []string{"А какие варианты есть?", "10"})
	if err != nil || result.Brief.SlideCount != 10 {
		t.Fatalf("a standalone count answer was not recovered: %+v, %v", result, err)
	}
}

func TestParseRejectsInvalidEnvelope(t *testing.T) {
	for _, raw := range []string{`{"topic":"x","run":true}`, `{"topic":5}`, `{"topic":""} {}`, "Разумеется, уже запускаю"} {
		if _, err := Parse(raw, []string{"Моя тема"}); err == nil {
			t.Errorf("accepted invalid intake output %q", raw)
		}
	}
}

func TestParseDoesNotResumeACountThatTheUserChanged(t *testing.T) {
	result, err := Parse(`{"slide_count":5,"count_evidence":"5 слайдов","topic":"Можешь придумать тему сам"}`, []string{
		"Предлагаю 5 слайдов. Можешь придумать тему сам.",
		"Хочу 8 слайдов.",
	})
	if err != nil || result.Brief.SlideCount != 0 || result.Brief.Topic != "" {
		t.Fatalf("assistant used an obsolete count or an unchosen topic: %+v, %v", result, err)
	}
}

func TestParseAcceptsExplicitCountAfterUnrelatedNumbers(t *testing.T) {
	result, err := Parse(`{"slide_count":10,"count_evidence":"10 слайдов"}`, []string{
		"Не придумывай статистику. Расскажи про 5 исследований на 10 слайдов.",
	})
	if err != nil || result.Brief.SlideCount != 10 {
		t.Fatalf("lost explicit count: %+v, %v", result, err)
	}
}

func TestParseAcceptsAnExplicitCountInAPoliteRequest(t *testing.T) {
	const response = `{"slide_count":5,"count_evidence":"5 слайдов"}`
	for _, input := range []string{"Можно сделать 5 слайдов?", "Сделай 5 слайдов, не придумывай статистику и не добавляй таблицу или график."} {
		result, err := Parse(response, []string{input})
		if err != nil || result.Brief.SlideCount != 5 {
			t.Errorf("explicit count lost in %q: %+v, %v", input, result, err)
		}
	}
}

func TestParseRequiresATopicEvenWhenEverythingElseIsDelegated(t *testing.T) {
	for _, topic := range []string{"5 слайдов", "Сделай презентацию на 5 слайдов", "остальное реши сам", "Сделай презентацию"} {
		raw := `{"topic":"` + topic + `","slide_count":5,"count_evidence":"5 слайдов","purpose":"реши сам","audience":"реши сам","style":"реши сам","key_points":"реши сам"}`
		result, err := Parse(raw, []string{"Сделай презентацию на 5 слайдов, остальное реши сам."})
		if err != nil || !slices.Equal(result.Brief.Missing(), []string{"topic"}) {
			t.Errorf("%q isn't a presentation topic: %+v, %v", topic, result, err)
		}
	}
}

func TestParseDoesNotRecycleOnePhraseAsAnEntireBrief(t *testing.T) {
	result, err := Parse(`{"topic":"Музей","slide_count":5,"count_evidence":"5 слайдов","purpose":"Музей","audience":"Музей","style":"Музей","key_points":"Музей"}`,
		[]string{"Тема — Музей", "5 слайдов"})
	if err != nil || len(result.Brief.Missing()) != 0 || result.Brief.Purpose+result.Brief.Audience+result.Brief.Style+result.Brief.KeyPoints != "" {
		t.Fatalf("accepted one phrase as multiple fields: %+v, %v", result, err)
	}
}

func TestParseKeepsTopicWhenTheModelNormalizesItsWording(t *testing.T) {
	const response = `{"topic":"3D-моделирование автомобилей","topic_evidence":"3D-моделировании автомобилей и реставрации деталей","slide_count":5,"count_evidence":"пять слайдов"}`
	result, err := Parse(response, []string{"Хочу пять слайдов о 3D-моделировании автомобилей и реставрации деталей."})
	if err != nil {
		t.Fatal(err)
	}
	if result.Brief.Topic != "3D-моделировании автомобилей и реставрации деталей" || result.Brief.SlideCount != 5 {
		t.Fatal("the brief lost the evidenced topic or slide count")
	}
	if slices.Contains(result.Brief.Missing(), "topic") || strings.Contains(result.Reply, "Какую тему") {
		t.Fatal("the assistant asked for a topic the user had already provided")
	}
}

func TestParseRejectsUnverifiedOrNonTopicEvidence(t *testing.T) {
	for _, evidence := range []string{"робототехника", "5 слайдов", "остальное реши сам"} {
		t.Run(evidence, func(t *testing.T) {
			raw := `{"topic":"робототехника","topic_evidence":"` + evidence + `","slide_count":5,"count_evidence":"5 слайдов","purpose":"реши сам","audience":"реши сам","style":"реши сам","key_points":"реши сам"}`
			result, err := Parse(raw, []string{"Сделай 5 слайдов, остальное реши сам."})
			if err != nil {
				t.Fatal(err)
			}
			if !slices.Equal(result.Brief.Missing(), []string{"topic"}) || result.Brief.PresentationPrompt() != "" {
				t.Fatal("unverified topic evidence made the deck ready to generate")
			}
		})
	}
}

func TestShortTopicsStartWithoutFollowup(t *testing.T) {
	for _, topic := range []string{"чёрные дыры", "Кофе", "3D-печать", "Как работает турбина?", "AI", "Мосты и тоннели"} {
		raw := `{"topic":"` + topic + `","slide_count":10,"count_evidence":"10"}`
		got, err := Parse(raw, []string{topic})
		if err != nil || got.Brief.Topic != topic || got.Brief.SlideCount != 5 || got.Brief.Missing() == nil || len(got.Brief.Missing()) != 0 || got.Brief.PresentationPrompt() == "" || strings.Contains(got.Reply, "?") {
			t.Error("short topic was blocked")
		}
		old, err := ParseTurn(raw, []string{topic}, "qwen_3_7_flash")
		if err != nil || len(old.Brief.Missing()) == 0 {
			t.Fatal("historical chat auto-started")
		}
	}
}
func TestMissingTopicAndExplicitCounts(t *testing.T) {
	for _, msg := range []string{"привет!", "нет", "🧑", "реши сам", "10", "сделай презентацию", "Сделай 5 слайдов"} {
		got, err := Parse(`{"topic":"`+msg+`"}`, []string{msg})
		if err != nil || !slices.Equal(got.Brief.Missing(), []string{"topic"}) || strings.Count(got.Reply, "?") != 1 {
			t.Error("non-topic triggered generation")
		}
	}
	for message, count := range map[string]int{"на десять слайдов": 10, "10": 10, "8 слайдов": 0, "восемь слайдов": 0, "100 слайдов": 0, "не 5 слайдов": 0, "5 или 10 слайдов": 0, "для 10 класса": 5} {
		got, err := Parse(`{"topic":"Физика"}`, []string{"Физика", message})
		if err != nil || got.Brief.SlideCount != count {
			t.Errorf("count %q: got %d", message, got.Brief.SlideCount)
		}
	}
}

func TestAssumptionsNeverReplaceUserEvidence(t *testing.T) {
	const raw = `{"topic":"Черные дыры","suggested_purpose":"объяснить на примере","suggested_audience":"школьники"}`
	got, err := Parse(raw, []string{"чёрные дыры"})
	if err != nil || got.Brief.Topic != "чёрные дыры" || got.Brief.Audience != "" || got.Brief.Purpose != "" {
		t.Fatal("lost original title or treated a suggestion as evidence")
	}
	prompt := got.Brief.PresentationPrompt()
	if strings.Count(prompt, "(предположение)") != 2 || !strings.Contains(prompt, "школьники") {
		t.Fatal("lost assumptions")
	}
	got, err = Parse(`{"topic":"Космос","audience":"для физиков","suggested_audience":"школьники"}`, []string{"Космос для физиков"})
	if err != nil || got.Brief.Audience != "для физиков" || strings.Contains(got.Brief.PresentationPrompt(), "школьники") {
		t.Fatal("replaced explicit audience")
	}
	got, err = Parse(raw, []string{"Привет"})
	if err != nil || got.Brief.PresentationPrompt() != "" {
		t.Fatal("suggestions created a topic")
	}
}

func TestScenarioFormatAndSlideCount(t *testing.T) {
	one := "## Тема\n- Тезис\n"
	var valid string
	for i := 0; i < 10; i++ {
		value := string(rune('а' + i))
		valid += "## Тема " + value + "\n- Механизм " + value + "\n@ Деталь " + value + "\n> Пояснение " + value + "\n"
	}
	if !ValidScenario(valid, 10) || ValidScenario(valid, 5) || ValidScenario(strings.Repeat(one, 10), 10) {
		t.Fatal("wrong number of slides")
	}
	for original, replacement := range map[string]string{
		"Механизм б": "Механизм а", "Тема б": "Тема а", "Деталь б": "Деталь а",
		"@ Деталь а": "", "> Пояснение а": "",
	} {
		if ValidScenario(strings.Replace(valid, original, replacement, 1), 10) {
			t.Fatal("invalid scene accepted")
		}
	}
	for _, bad := range []string{"# Заголовок\n- текст", "## Без тезиса", "Введение\n" + one, one + "- один\n- два\n- три\n", one + "- " + strings.Repeat("ф", 301), "## " + strings.Repeat("я", 161) + "\n- мысль"} {
		if ValidScenario(valid+bad, 10) {
			t.Fatal("uneditable content passed validation")
		}
	}
}

func TestClarificationsDoNotInventTopicOrRequireAllAnswers(t *testing.T) {
	choices := Clarifications{Audience: "Коллеги", SlideCount: 10, Details: "Сравнить два метода"}
	if got, err := (Brief{}).WithClarifications(choices); err != nil || got.PresentationPrompt() != "" {
		t.Fatal("missing topic bypassed")
	}
	original := Brief{Topic: "Мосты", Notes: "Только факты", Style: "деловой", SlideCount: 5}
	got, err := original.WithClarifications(choices)
	if err != nil || got.SlideCount != 10 || got.Style != original.Style || got.Notes != "Только факты\nСравнить два метода" || original.SlideCount != 5 {
		t.Fatal("lost original facts or user choices")
	}
	for _, bad := range []Clarifications{{Details: strings.Repeat("x", 501)}, {Style: "\x00"}, {Audience: strings.Repeat("ы", 161)}, {SlideCount: 8}} {
		if _, err := original.WithClarifications(bad); err == nil {
			t.Fatal("invalid choice accepted")
		}
	}
}
