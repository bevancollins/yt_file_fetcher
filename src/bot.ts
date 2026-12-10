import 'dotenv/config';
import { Bot, InputFile } from 'grammy';
import { mkdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { YtDlp } from 'ytdlp-nodejs';

const downloads_directory = join(process.cwd(), 'downloads');
await mkdir(downloads_directory, { recursive: true });

const ytdlp = new YtDlp();
await ytdlp.downloadFFmpeg();

const bot_token = process.env.TELEGRAM_BOT_TOKEN;

if (!bot_token)
  throw new Error('TELEGRAM_BOT_TOKEN is not configured');

const bot = new Bot(bot_token);

bot.command('start', async (ctx) => {
  await ctx.reply(
    'Welcome to YouTube File Fetcher!\n\nSend me a YouTube link and I will convert it to MP3.'
  );
});

bot.on('message:text', async (ctx) => {
  if (ctx.chat.type !== 'private')
    return;

  const message = ctx.message.text.trim();

  if (!message.startsWith('http://') &&
      !message.startsWith('https://')) {
    await ctx.reply('Please send me a YouTube URL.');
    return;
  }

  await ctx.reply('Downloading your audio. This may take a little while...');

  try {
    const result_ = await ytdlp
      .download(message)
      .extractAudio()
      .audioFormat('mp3')
      .audioQuality('0')
      .embedMetadata()
      .embedThumbnail()
      .output(downloads_directory)
      .run();

    const file_path = result_.filePaths[0];

    if (!file_path)
      throw new Error('yt-dlp did not return an output filename');

    try {
      await ctx.replyWithAudio(new InputFile(file_path));
    } finally {
      void unlink(file_path).catch(() => {});
    }
  } catch (error) {
    console.error('Download failed:', error);
    await ctx.reply('Sorry, I could not download that video.');
  }
});


bot.catch((error) => {
  console.error('Telegram bot error:', error);
});

console.log('Starting Telegram bot...');

await bot.start();

console.log('Telegram bot stopped.');
