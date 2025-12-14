Короткая инструкция по деплою приложения

Вариант A — Docker (рекомендуется)

1) Собрать и запустить локально:

```bash
docker build -t forum-app:latest .
docker run -d --name forum -p 3000:3000 -v $(pwd)/forum.db:/app/forum.db forum-app:latest
```

2) На VPS с Docker / Docker Compose:

```bash
# скопировать проект на сервер
scp -r . user@your-server:/home/user/app
ssh user@your-server
cd /home/user/app
docker-compose up -d --build
```

3) Настроить обратный прокси (nginx) и HTTPS (Let's Encrypt):

- Установите nginx и certbot.
- Настройте серверный блок nginx, чтобы проксировать запросы к `http://127.0.0.1:3000`.
- Получите сертификат с помощью certbot и включите автоматическое перенаправление на HTTPS.

Вариант B — platform-as-a-service (Railway / Render / Fly / Heroku)

- Большинство PaaS поддерживают Docker deploy. Загрузите репозиторий и настройте деплой через Dockerfile.
- Убедитесь, что в сервисе выставлен `PORT` и переменные окружения.

Замечания и безопасность

- Приложение использует sqlite (файл `forum.db`). Для продакшн лучше использовать отдельный managed DB (Postgres) или обеспечить бэкапы `forum.db`.
- Защитите секрет сессии: в `server.js` замените строку `secret: 'change-this-secret'` на значимое значение из переменных окружения.
- Настройте firewall и ограничьте доступ по SSH.

Если хотите, могу: сгенерировать `nginx` конфиг и пример systemd unit или пройти шаги деплоя на выбранном провайдере — скажите какой.
