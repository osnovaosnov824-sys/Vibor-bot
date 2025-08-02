require('dotenv').config();
const TelegramBot = require('node-telegram-bot-api');
const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true });
require('dotenv').config({ quiet: true });
const questions = require('./questions.json');

function getRandomQuestion() {
  return questions[Math.floor(Math.random() * questions.length)];
}

bot.getMe().then(botInfo => {
  bot.me = botInfo;
});

async function askNextQuestion(chatId, game) {
  // Если currentPlayerIndex не задан, ставим 0
  if (game.currentPlayerIndex === undefined) {
    game.currentPlayerIndex = 0;
  }

  // Если дошли до конца списка — начинаем сначала
  if (game.currentPlayerIndex >= game.participants.length) {
    game.currentPlayerIndex = 0;
  }

  // Берём текущего игрока
  const currentPlayer = game.participants[game.currentPlayerIndex];

  // Берём случайный вопрос
  const question = getRandomQuestion();

  // Формируем сообщение
  const text = `👤 Отвечает: @${currentPlayer}
🎲 Выбор: ${question}`;

  // Отправляем сообщение с кнопками
  await bot.sendMessage(chatId, text, {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Далее ⏩️', callback_data: 'next_question' }],
        [{ text: 'Закончить игру 🚫', callback_data: 'end_game' }]
      ]
    }
  });

  // Переходим к следующему игроку для следующего вызова
  game.currentPlayerIndex++;
}



bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;

  const text = `*Добро пожаловать в игру "А что выберешь ты?"* 🎲

Твоя задача — выбрать из двух вариантов то, что подходит тебе!

Например: _В прямом эфире признать "Я мечтаю, чтобы меня отшлёпал Басков" или написать в семейный чат "Я подсела на порно с клоунами"? 🤡_

👇 Нажимай кнопку ниже для начала игры!`;

  // Проверка: личка или группа
  const isPrivate = msg.chat.type === 'private';

  const buttons = [
    [{ text: '🎮 Начать игру', callback_data: 'next' }],
    [{ text: '⁉️ Как играть', url:'https://telegra.ph/Kak-polzovatsya-botom-A-chto-vyberesh-ty-07-30-2' }]
  ];

  // Добавляем кнопку "Добавить в группу" только если бот запущен в личке
  if (isPrivate && bot.me?.username) {
    buttons.push([
      {
        text: '👥 Добавить в группу',
        url: `https://t.me/${bot.me.username}?startgroup=true`
      }
    ]);
  }

  bot.sendMessage(chatId, text, {
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: buttons
    }
  });
});


// Состояние игры по чатам
const games = {};

// Функция обновления списка участников в сообщении
function updateGameMessage(chatId, messageId) {
  const game = games[chatId];
  if (!game) return;

  let participantsText = 'Список участников:\n';
  if (game.participants.length === 0) {
    participantsText += '_никого пока нет_';
  } else {
    participantsText += game.participants.map(u => `- @${u}`).join('\n');
  }

  const text = `Чтобы стать участником, нажми кнопку "Я в деле ✅️", чтобы выйти из игры – "Передумал ❌️".\n\n${participantsText}`;

  bot.editMessageText(text, {
    chat_id: chatId,
    message_id: messageId,
    parse_mode: 'Markdown',
    reply_markup: {
      inline_keyboard: [
        [
          { text: 'Я в деле ✅️', callback_data: 'join' },
          { text: 'Передумал❌️', callback_data: 'leave' }
        ],
        [
          { text: 'Старт 🚀', callback_data: 'start_game' }
        ]
      ]
    }
  }).catch(err => {
    // Игнорируем ошибки, например если сообщение удалили
  });
}

// Обработка нажатия кнопок
bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const user = query.from;
  const username = user.username || user.first_name || 'unknown';

  // Инициализация состояния для чата
  if (!games[chatId]) {
    games[chatId] = {
      participants: [],
      messageId: null,
      started: false,
    };
  }
  const game = games[chatId];

  switch (query.data) {
    case 'next':
      // Запускаем приглашение для входа в игру
      const sentMsg = await bot.sendMessage(chatId, 'Чтобы стать участником, нажми кнопку "Я в деле ✅️", чтобы выйти из игры – кнопку "Передумал ❌️".\n\nСписок участников:\n_никого пока нет_', {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [
              { text: 'Я в деле ✅️', callback_data: 'join' },
              { text: 'Передумал ❌️', callback_data: 'leave' }
            ],
            [
              { text: 'Старт 🚀', callback_data: 'start_game' }
            ]
          ]
        }
      });
      game.messageId = sentMsg.message_id;
      game.participants = [];
      game.started = false;
      break;

    case 'join':
      if (!game.participants.includes(username)) {
        game.participants.push(username);
        await updateGameMessage(chatId, game.messageId);
      }
      break;

    case 'leave':
      if (game.participants.includes(username)) {
        game.participants = game.participants.filter(u => u !== username);
        await updateGameMessage(chatId, game.messageId);
      }
      break;

    case 'start_game':
      if (game.participants.length === 0) {
        bot.answerCallbackQuery(query.id, { text: 'Нужно хотя бы 1 участник, чтобы начать игру.', show_alert: true });
      } else {
        game.started = true;
       bot.answerCallbackQuery(query.id, { text: 'Игра начинается!' });
    askNextQuestion(chatId, game); // Запускаем первый вопрос
  }
      break;

  case 'next_question':
  askNextQuestion(chatId, game);
  break;

case 'end_game':
  bot.sendMessage(chatId, 'Игра окончена! Спасибо за участие!');
  delete games[chatId]; // Очистка состояния игры
  break;

  }

  

  // Обязательно ответь на callback_query, чтобы убрать "часики"
  bot.answerCallbackQuery(query.id).catch(() => { });
});

bot.onText(/\/join/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username || msg.from.first_name;

  if (!games[chatId]) return bot.sendMessage(chatId, 'Игра не запущена.');

  const game = games[chatId];
  if (!game.participants.includes(username)) {
    game.participants.push(username);
    updateGameMessage(chatId, game.messageId);
    bot.sendMessage(chatId, `${username} присоединился к игре!`);
  } else {
    bot.sendMessage(chatId, `${username}, ты уже в игре.`);
  }
});

bot.onText(/\/leave/, (msg) => {
  const chatId = msg.chat.id;
  const username = msg.from.username || msg.from.first_name;

  if (!games[chatId]) return bot.sendMessage(chatId, 'Игра не запущена.');

  const game = games[chatId];
  if (game.participants.includes(username)) {
    game.participants = game.participants.filter(u => u !== username);
    updateGameMessage(chatId, game.messageId);
    bot.sendMessage(chatId, `${username} покинул игру.`);
  } else {
    bot.sendMessage(chatId, `${username}, ты не в игре.`);
  }
});

