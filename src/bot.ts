import 'dotenv/config';
import { Bot, InputFile } from 'grammy';
import { mkdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { createReadStream } from 'node:fs';
import { Transform } from 'node:stream';
import { YtDlp, type VideoProgress } from 'ytdlp-nodejs';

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

  const status_message = await ctx.reply('processing...');
  let status_update = (text: string) => {
    void ctx.api.editMessageText(
        ctx.chat.id, status_message.message_id, text
      ).catch(() => {});
    };

  let last_percentage = -1;

  try {
    const result = await ytdlp
      .download(message)
      .extractAudio()
      .audioFormat('mp3')
      .audioQuality('0')
      .embedMetadata()
      .embedThumbnail()
      .output(downloads_directory)
      .on('start', () => {
          status_update('downloading video...');
        })
      .on('progress', (progress: VideoProgress) => {
          if (progress.percentage) {
            const percentage = Math.floor(progress.percentage / 5) * 5;

            // Only update when another 5% has been downloaded.
            if (percentage !== last_percentage) {
              last_percentage = percentage;

              status_update(`downloading video... ${percentage}%`);
            }
          }
        })
      .on('finish', () => {
          status_update('downloading video... 100%');
        })
      .run();

    const file_path = result.filePaths[0];

    if (!file_path)
      throw new Error('yt-dlp did not return an output filename');

    const file_size = (await stat(file_path)).size;
    let uploaded_bytes = 0;
    last_percentage = -1;

    const progress_stream = new Transform({
      transform(chunk, encoding, callback) {
        uploaded_bytes += chunk.length;

        // Only update when another 5% has been downloaded.
        const percentage = Math.floor(uploaded_bytes / file_size * 20) * 5;
        if (percentage !== last_percentage) {
          status_update(`uploading audio... ${percentage}%`);

          last_percentage = percentage;
        }

        callback(null, chunk);
      }
    });

    try {
      const file_stream = createReadStream(file_path);

      file_stream.pipe(progress_stream);

      await ctx.replyWithAudio(new InputFile(progress_stream));
    } finally {
      void unlink(file_path).catch(() => {});
    }

    status_update('done');

  } catch (error) {
    console.error('failed:', error);
    await ctx.reply('Sorry, I could not download that video.');
  }
});


bot.catch((error) => {
  console.error('Telegram bot error:', error);
});

console.log('Starting Telegram bot...');

await bot.start();

console.log('Telegram bot stopped.');
