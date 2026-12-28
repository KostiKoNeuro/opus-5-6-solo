# Claude Opus 5.6: пять тестов / five tests

[YouTube-канал «Ботанутый Костя» / YouTube channel](https://www.youtube.com/@kosti_neuro)

[Смотреть ролик на YouTube](https://youtu.be/vEabXXmWHdE) · [Watch the video (in Russian)](https://youtu.be/vEabXXmWHdE)

[Играть в браузере / Play in the browser](https://rating.kostya.app/opus-5-6/) · [Все модели в рейтинге / All models in the rating](https://rating.kostya.app)

Claude Opus 5.6 в Claude Code, максимальные размышления: пять заданий, по одному промпту, без правок. Порядок как в ролике.

Claude Opus 5.6 in Claude Code at maximum thinking: five tasks, one prompt each, no edits. Same order as in the video.

> В README игр и в `PLOT.md` есть сюжет и сюрпризы. Сначала поиграйте. / The games' own README files and `PLOT.md` contain spoilers. Play first.

| # | Тест / Test | Промпт / Prompt | Время / Time | Токены / Tokens | По тарифу API / API price |
|---|---|---|---:|---:|---:|
| 1 | [Снег на рабочем столе: Snowdrift / Desktop snow](1-desktop-snow/game) | [RU](1-desktop-snow/prompt.ru.md) · [EN](1-desktop-snow/prompt.en.md) | 1:24:19 | 20,18 M | $16.73 |
| 2 | [Новогодний мультфильм / New Year cartoon](https://rating.kostya.app/opus-5-6/cartoon/) | [RU](2-cartoon/prompt.ru.md) · [EN](2-cartoon/prompt.en.md) | 30:22 | 4,54 M | $6.55 |
| 3 | [Снежный шар / Snow globe](https://rating.kostya.app/opus-5-6/snow-globe/) | [RU](3-snow-globe/prompt.ru.md) · [EN](3-snow-globe/prompt.en.md) | 1:54:59 | 30,19 M | $23.96 |
| 4 | [Бой снежками: бот Snow Way Out / Snowball bot](https://rating.kostya.app/opus-5-6/snowball-bot/) | [RU](4-snowball-bot/prompt.ru.md) · [EN](4-snowball-bot/prompt.en.md) | 1:28:39 | 15,36 M | $9.75 |
| 5 | [Своя GTA: Loophole / GTA-style game](https://rating.kostya.app/opus-5-6/gta/) | [RU](5-gta/prompt.ru.md) · [EN](5-gta/prompt.en.md) | 2:57:40 | 47,07 M | $36.26 |
| | **Итого / Total** | | **8:15:59** | **117,34 M** | **$93.25** |

Модель работала по подписке, доплаты не было: цена посчитана по токенам и тарифу API. Большая часть токенов взята из кэша. Три фона и музыка мультфильма заказаны через kie.ai, отдельно $0,15.

The model ran on a subscription with no extra spend; prices are the API list rate for the same tokens, most of them cached. The cartoon's three backgrounds and music were ordered through kie.ai for another $0.15.

<details>
<summary>Оценки (спойлер: сначала посмотрите ролик) / Scores (spoiler: watch the video first)</summary>

| # | Тест / Test | Оценка / Score |
|---|---|---:|
| 1 | Снег на рабочем столе / Desktop snow | 10/10 |
| 2 | Мультфильм / Cartoon | 9,5/10 |
| 3 | Снежный шар / Snow globe | 10/10 |
| 4 | Бой с чемпионом / Snowball bot | 10/10 |
| 5 | Своя GTA / GTA | 10/10 |
| | **Итого / Total** | **49,5/50** |

</details>

## Как запустить / How to run

- **1, снег / snow:** Windows 11, `1-desktop-snow/game/Snowdrift.exe`, установка не нужна. Выход: снежинка у часов, правая кнопка мыши, Exit. У файла нет цифровой подписи, Windows может предупредить. / No install. To quit, right-click the snowflake by the clock and choose Exit. The file is unsigned, so Windows may warn you.
- **2, 3, 5:** откройте `game/index.html` в Chrome или Edge. / Open `game/index.html` in Chrome or Edge.
- **4, бой / fight:** в папке `4-snowball-bot/arena` запустите `python -m http.server 8765` и откройте / run the server in that folder and open
  `http://localhost:8765/arena.html?blue=bots/my-bot.js&red=bots/champion.js&blueLabel=Claude-Opus-5.6&redLabel=Champion`

## Исходники / Source code

| Папка / Folder | Код / Code |
|---|---|
| `1-desktop-snow/game` | C++ и шейдеры в `src`, сборка `build.cmd`, проверки в `tests` / C++ and shaders, build script, tests |
| `2-cartoon/game/src` | сцены, рисунки, звук и сборка / scenes, art, sound and build scripts |
| `3-snow-globe/game/src` | JavaScript, сборка `build.sh` / JavaScript and build script |
| `4-snowball-bot/arena/bots/my-bot.js` | бот модели, остальное в `arena` наше / the model's bot; the rest of `arena` is ours |
| `5-gta/game/assets/src` | JavaScript, команда сборки в README игры / JavaScript; build command in the game's README |

Файлы модели лежат без изменений, кроме одного: в HTML-страницы добавлена проверка адреса сайта. Не вошли служебная инструкция к генератору картинок, файл настроек снега, который программа создаёт сама, и вторая дорожка музыки, которую мультфильм не использует.

The model files are unchanged except for a site address check added to the HTML pages. Left out: a note on the image generation tool, the settings file the snow program writes itself, and a second music take the cartoon does not use.

## Источники и лицензии / Sources and licences

| Где / Where | Что / What | Лицензия / Licence |
|---|---|---|
| 3 | [Christmas Photo Studio 01](https://polyhaven.com/a/christmas_photo_studio_01), Sergej Majboroda / Poly Haven | CC0 |
| 3 | [Dark Wood](https://polyhaven.com/a/dark_wood), Dario Barresi, Dimitrios Savva, Rico Cilliers / Poly Haven | CC0 |
| 3, 5 | [three.js](https://threejs.org) 0.188 | MIT |
| 3 | Мелодии / Melodies: Jingle Bells, Silent Night, Carol of the Bells, We Wish You a Merry Christmas, Deck the Halls | public domain |
| 5 | Люди и машины / People and cars: [Quaternius](https://quaternius.com) | CC0 1.0 |
| 5 | Музыка / Music: Kevin MacLeod ([incompetech.com](https://incompetech.com)): "Crossing the Chasm", "Deep Haze", "Funkorama", "Local Forecast - Elevator", "Neon Laser Horizon", "Protofunk", "Volatile Reaction". Перекодирована, громкость выровнена / re-encoded and levelled | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| 5 | Шрифты / Fonts: Anton, Barlow Condensed, Monoton, Pacifico, Righteous, Share Tech Mono | SIL OFL 1.1 |
| 5 | [Rapier](https://rapier.rs) 0.21 | Apache-2.0 |
| 5 | Голоса / Voices: [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | Apache-2.0 |

Полные таблицы: / Full tables: [3-snow-globe](3-snow-globe/game/README.md), [5-gta](5-gta/game/README.md). Тексты лицензий GTA: / GTA licence texts: `5-gta/game/assets/licenses`.

## Лицензия / License

Играть, смотреть код и запускать у себя можно. Перезаливать игры на другие сайты и продавать нельзя без письменного разрешения автора, подробности в [LICENSE](LICENSE).

You may play, read the code and run it locally. Re-uploading or selling the games needs the author's written permission, see [LICENSE](LICENSE).

[Telegram](https://t.me/kostik_neuro) · [YouTube](https://www.youtube.com/@kosti_neuro) · [Рейтинг / Rating](https://rating.kostya.app)
