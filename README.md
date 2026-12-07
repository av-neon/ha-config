# ha-config

Файлы Home Assistant: анимированная карточка ворот и вкладка «Ворота».

| Файл | Куда в HA | Что это |
|---|---|---|
| `www/gate-anim-card.js` | `/config/www/gate-anim-card.js` | Карточка `custom:gate-anim-card`: распашные ворота (`style: swing`) и рольставни (`style: roller`) |
| `dashboards/gates_view.yaml` | `/config/dashboards/gates_view.yaml` | Вкладка «Ворота» основного дашборда |
| `docs/gate-anim-preview.html` | — | Превью карточки, открывается в браузере без HA |

## Подключение

`configuration.yaml`, в `lovelace: resources:`:

```yaml
    - url: /local/gate-anim-card.js?v=7
      type: module
```

После каждого изменения карточки увеличивайте `?v=` и перезапускайте HA, иначе браузеры и приложение останутся на старой версии.

`ui-lovelace.yaml`, в конец `views:`:

```yaml
  - !include dashboards/gates_view.yaml
```

## Как работает карточка

- Нажатие на картинку работает как пульт с одной кнопкой: открыть → стоп → закрыть → стоп. После стопа следующее нажатие едет в обратную сторону.
- Каждое нажатие отправляет одну команду на `press_entity` (`turn_on` для импульсного реле главных ворот, `toggle` для GDC311ZBQ1 гаражей).
- Положение считается по времени хода (`travel_time`: ворота 17 с, гаражи 22 с). При стопе положение запоминается и держится до следующего нажатия.
- Датчик «закрыто» всегда рисует полностью закрытыми. После команды «открыть» карточка ждёт до 5 с, пока ворота сойдут с датчика.
- Между нажатиями пауза `tap_lock` (4 с), лишние нажатия игнорируются.
- Состояние хранится в `localStorage` браузера, переживает перезагрузку страницы.

Все параметры описаны в шапке `www/gate-anim-card.js`.

## Свет в санузле по освещённости

`includes/automation/motion.yaml` → `/config/includes/automation/motion.yaml` (автоматизации по движению/присутствию).

`motion_wc_on`: при появлении присутствия (`binary_sensor.wc_human_presence_presence`) читает освещённость `sensor.wc1_lighting_illuminance` до включения света. Если светлее порога «светло», свет не включается. Иначе включает реле спотов `switch.wc1`, ждёт, пока DL1/DL2 появятся в сети (~5 с), и задаёт яркость:

- ниже порога «темно» 100%, между порогами плавно до «минимальной дневной яркости»;
- в ночное время (по умолчанию 22:00–07:00) ночная яркость;
- если свет выключили меньше 20 с назад, просто включает реле (датчик ещё видит остаточный свет).

Настройки (помощники в зоне «Санузел», созданы в UI):

| Помощник | По умолчанию |
|---|---|
| `input_number.sanuzel_porog_svetlo` | 50 lx |
| `input_number.sanuzel_porog_temno` | 5 lx |
| `input_number.sanuzel_minimalnaia_dnevnaia_iarkost` | 30% |
| `input_number.sanuzel_nochnaia_iarkost` | 10% |
| `input_datetime.sanuzel_nachalo_nochnogo_rezhima` | 22:00 |
| `input_datetime.sanuzel_konets_nochnogo_rezhima` | 07:00 |
