require('dotenv').config();
const {
  Client,
  GatewayIntentBits,
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  SlashCommandBuilder,
  ChannelType,
  PermissionFlagsBits,
  EmbedBuilder
} = require("discord.js");

const { QuickDB } = require("quick.db");
const Canvas = require("canvas");
const path = require("path");
const fs = require("fs");

const db = new QuickDB();

const SERVER_DISPLAY_NAME = "Nightfall";

const CHANNELS = {
  CHAT: ["𓏲💭﹒chat", "chat"],
  COME_GO: ["⬩⛩️﹒come-n-go", "come-n-go"],
  INTRO: ["𓏲⚔️﹒intro", "intro"],
  LEVEL: ["𓏲📊﹒level", "level"]
};

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates
  ]
});

/* =========================
   HELPER
========================= */

function normalizeChannelName(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

function findChannel(guild, ...names) {
  const wanted = names.flat().filter(Boolean);
  const normalizedWanted = wanted.map(normalizeChannelName);

  return (
    guild.channels.cache.find(ch =>
      wanted.includes(ch.name)
    ) ||
    guild.channels.cache.find(ch =>
      normalizedWanted.includes(normalizeChannelName(ch.name))
    ) ||
    guild.channels.cache.find(ch =>
      normalizedWanted.some(name =>
        normalizeChannelName(ch.name).includes(name)
      )
    )
  );
}

function safeText(text, max = 30) {
  if (!text) return "-";
  return String(text).replace(/\n/g, " ").trim().slice(0, max);
}

function getLevelFromXp(xp) {
  return Math.floor(0.1 * Math.sqrt(xp));
}

function parseEmbedColor(colorInput) {
  if (!colorInput) return 0xf5e5ba;

  const clean = colorInput.replace("#", "").trim();

  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return parseInt(clean, 16);
  }

  return 0xf5e5ba;
}

function isValidUrl(text) {
  try {
    new URL(text);
    return true;
  } catch {
    return false;
  }
}

function drawRoundedRect(ctx, x, y, w, h, r, fill = true, stroke = false) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();

  if (fill) ctx.fill();
  if (stroke) ctx.stroke();
}

function drawStar(ctx, cx, cy, spikes, outerRadius, innerRadius, color) {
  let rot = Math.PI / 2 * 3;
  let x = cx;
  let y = cy;
  const step = Math.PI / spikes;

  ctx.beginPath();
  ctx.moveTo(cx, cy - outerRadius);

  for (let i = 0; i < spikes; i++) {
    x = cx + Math.cos(rot) * outerRadius;
    y = cy + Math.sin(rot) * outerRadius;
    ctx.lineTo(x, y);
    rot += step;

    x = cx + Math.cos(rot) * innerRadius;
    y = cy + Math.sin(rot) * innerRadius;
    ctx.lineTo(x, y);
    rot += step;
  }

  ctx.lineTo(cx, cy - outerRadius);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawFittedText(ctx, text, x, y, maxWidth, startSize, minSize, color, fontFamily = "Arial", weight = "") {
  let size = startSize;
  ctx.fillStyle = color;

  while (size >= minSize) {
    ctx.font = `${weight} ${size}px ${fontFamily}`.trim();
    if (ctx.measureText(text).width <= maxWidth) break;
    size--;
  }

  ctx.fillText(text, x, y);
}

function drawBarcode(ctx, text, centerX, y, maxWidth, height, color = "#f5e5ba") {
  const clean = safeText(text, 20);
  const bars = [];

  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);

    for (let j = 0; j < 7; j++) {
      const bit = (code >> j) & 1;
      bars.push(bit ? 3 : 1.4);
      bars.push(1.6);
    }

    bars.push(2.6);
  }

  const totalBaseWidth = bars.reduce((a, b) => a + b, 0);
  const scale = totalBaseWidth > maxWidth ? maxWidth / totalBaseWidth : 1;
  let currentX = centerX - (totalBaseWidth * scale) / 2;

  ctx.fillStyle = color;

  for (let i = 0; i < bars.length; i += 2) {
    const lineWidth = bars[i] * scale;
    const gap = (bars[i + 1] || 0) * scale;
    const barHeight = height - ((i * 2) % 10);

    ctx.fillRect(currentX, y + (height - barHeight), lineWidth, barHeight);
    currentX += lineWidth + gap;
  }
}

function drawFallbackSpaceBackground(ctx, width, height) {
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, "#091230");
  gradient.addColorStop(0.45, "#182354");
  gradient.addColorStop(1, "#0b1330");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  for (let i = 0; i < 180; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 2.2 + 0.4;
    const alpha = Math.random() * 0.7 + 0.2;

    ctx.fillStyle = `rgba(255,255,255,${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 20; i++) {
    const x = Math.random() * width;
    const y = Math.random() * height;
    const size = Math.random() * 5 + 2;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, size * 4);

    glow.addColorStop(0, "rgba(180,220,255,0.55)");
    glow.addColorStop(1, "rgba(180,220,255,0)");

    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, size * 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

async function applyThemeBackground(ctx, width, height) {
  const bgPath = path.join(__dirname, "assets", "stars-bg.png");
  let bgLoaded = false;

  try {
    const bgImage = await Canvas.loadImage(bgPath);
    ctx.drawImage(bgImage, 0, 0, width, height);
    bgLoaded = true;
  } catch {
    bgLoaded = false;
  }

  if (!bgLoaded) {
    drawFallbackSpaceBackground(ctx, width, height);
  }

  ctx.fillStyle = "rgba(24, 35, 84, 0.72)";
  ctx.fillRect(0, 0, width, height);
}

async function getMemberNumber(guild, userId) {
  const members = await guild.members.fetch();

  const sorted = [...members.values()]
    .filter(member => member.joinedTimestamp)
    .sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);

  const index = sorted.findIndex(member => member.user.id === userId);

  if (index === -1) return guild.memberCount;
  return index + 1;
}

function buildMemberNumberMap(members) {
  const sorted = [...members.values()]
    .filter(member => member.joinedTimestamp)
    .sort((a, b) => a.joinedTimestamp - b.joinedTimestamp);

  const map = new Map();

  for (let i = 0; i < sorted.length; i++) {
    map.set(sorted[i].user.id, i + 1);
  }

  return map;
}

async function getGuildXp(guildId, userId) {
  return (await db.get(`xp_${guildId}_${userId}`)) || 0;
}

async function setGuildXp(guildId, userId, xp) {
  return db.set(`xp_${guildId}_${userId}`, xp);
}

async function getGuildLevel(guildId, userId) {
  return (await db.get(`level_${guildId}_${userId}`)) || 0;
}

async function setGuildLevel(guildId, userId, level) {
  return db.set(`level_${guildId}_${userId}`, level);
}

async function addGuildXp(guildId, userId, amount) {
  const xp = await getGuildXp(guildId, userId);
  const newXp = xp + amount;
  await setGuildXp(guildId, userId, newXp);
  return newXp;
}

function makeGifAttachment(fileName, outputName) {
  const filePath = path.join(__dirname, "assets", fileName);

  if (!fs.existsSync(filePath)) return null;

  return new AttachmentBuilder(filePath, {
    name: outputName
  });
}

function channelCanSend(targetChannel, botMember) {
  const perms = targetChannel.permissionsFor(botMember);

  if (!perms?.has(PermissionFlagsBits.ViewChannel)) return false;

  if (
    targetChannel.type === ChannelType.PublicThread ||
    targetChannel.type === ChannelType.PrivateThread ||
    targetChannel.type === ChannelType.AnnouncementThread
  ) {
    return perms.has(PermissionFlagsBits.SendMessagesInThreads);
  }

  return perms.has(PermissionFlagsBits.SendMessages);
}

/* =========================
   CARD GENERATOR
========================= */

async function createIntroCard(interaction, formData, memberNumber) {
  const canvas = Canvas.createCanvas(980, 600);
  const ctx = canvas.getContext("2d");

  await applyThemeBackground(ctx, canvas.width, canvas.height);

  ctx.strokeStyle = "#f5e5ba";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 18, 18, 944, 564, 20, false, true);

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "italic bold 70px Georgia";
  ctx.fillText("Nightfall", 48, 92);

  drawStar(ctx, 385, 50, 5, 18, 7, "#f5e5ba");
  drawStar(ctx, 430, 86, 5, 10, 4, "#f5e5ba");
  drawStar(ctx, 358, 101, 5, 8, 3, "#f5e5ba");
  drawStar(ctx, 450, 36, 5, 7, 3, "#f5e5ba");

  drawFittedText(ctx, "Introduction Card", 600, 68, 300, 34, 24, "#f5e5ba", "Georgia", "bold");

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "22px Trebuchet MS";
  ctx.fillText(`Member No. : ${memberNumber}`, 600, 106);

  const photoX = 58;
  const photoY = 140;
  const photoW = 320;
  const photoH = 320;

  ctx.strokeStyle = "#f5e5ba";
  ctx.lineWidth = 3;
  ctx.strokeRect(photoX, photoY, photoW, photoH);

  const avatar = await Canvas.loadImage(
    interaction.user.displayAvatarURL({ extension: "png", size: 512 })
  );

  ctx.drawImage(avatar, photoX, photoY, photoW, photoH);

  const displayName = safeText(interaction.member?.displayName || interaction.user.username, 20);
  const photoCenterX = photoX + photoW / 2;

  drawBarcode(ctx, displayName, photoCenterX, 480, 220, 62, "#f5e5ba");

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "18px Trebuchet MS";
  ctx.textAlign = "center";
  ctx.fillText(displayName, photoCenterX, 558);
  ctx.textAlign = "left";

  const labelX = 435;
  const lineStartX = 655;
  const lineEndX = 900;
  const rowStartY = 160;
  const rowGap = 72;

  const fields = [
    { label: "Name", value: formData.name },
    { label: "Birthday", value: formData.birthday },
    { label: "Pronoun", value: formData.pronoun },
    { label: "Zodiac - MBTI", value: formData.zodiacMbti },
    { label: "Regional", value: formData.regional }
  ];

  for (let i = 0; i < fields.length; i++) {
    const rowY = rowStartY + i * rowGap;

    ctx.fillStyle = "#f5e5ba";
    ctx.font = "bold 28px Trebuchet MS";
    ctx.fillText(`${fields[i].label} :`, labelX, rowY);

    ctx.strokeStyle = "rgba(245,229,186,0.8)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(lineStartX, rowY + 8);
    ctx.lineTo(lineEndX, rowY + 8);
    ctx.stroke();

    drawFittedText(
      ctx,
      fields[i].value,
      lineStartX + 8,
      rowY,
      lineEndX - lineStartX - 16,
      28,
      16,
      "#ffffff",
      "Trebuchet MS"
    );
  }

  return new AttachmentBuilder(canvas.toBuffer("image/png"), {
    name: "introcard.png"
  });
}

async function createLevelUpCard(member, oldLevel, newLevel) {
  const canvas = Canvas.createCanvas(360, 115);
  const ctx = canvas.getContext("2d");

  await applyThemeBackground(ctx, canvas.width, canvas.height);

  ctx.strokeStyle = "#f5e5ba";
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, 8, 8, 344, 99, 15, false, true);

  const avatar = await Canvas.loadImage(
    member.user.displayAvatarURL({ extension: "png", size: 256 })
  );

  ctx.save();
  ctx.beginPath();
  ctx.arc(55, 58, 28, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(avatar, 27, 30, 56, 56);
  ctx.restore();

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "bold 23px Trebuchet MS";
  ctx.fillText("Level-up!", 100, 45);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 22px Trebuchet MS";
  ctx.fillText(`${oldLevel} • ${newLevel}`, 100, 73);

  drawFittedText(
    ctx,
    safeText(member.displayName || member.user.username, 18),
    100,
    96,
    210,
    15,
    11,
    "#cfd7ff",
    "Trebuchet MS"
  );

  return new AttachmentBuilder(canvas.toBuffer("image/png"), {
    name: "levelup-card.png"
  });
}

async function createLeaderboardCard(guild, topUsers) {
  const canvas = Canvas.createCanvas(1000, 720);
  const ctx = canvas.getContext("2d");

  await applyThemeBackground(ctx, canvas.width, canvas.height);

  ctx.strokeStyle = "#f5e5ba";
  ctx.lineWidth = 4;
  drawRoundedRect(ctx, 18, 18, 964, 684, 20, false, true);

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "italic bold 64px Georgia";
  ctx.fillText("Nightfall", 48, 86);

  drawStar(ctx, 350, 48, 5, 16, 6, "#f5e5ba");
  drawStar(ctx, 390, 78, 5, 9, 4, "#f5e5ba");
  drawStar(ctx, 422, 40, 5, 7, 3, "#f5e5ba");

  drawFittedText(ctx, "Leaderboard", 700, 68, 240, 38, 24, "#f5e5ba", "Georgia", "bold");
  drawFittedText(ctx, `Top Activity in ${SERVER_DISPLAY_NAME}`, 700, 105, 240, 20, 13, "#f5e5ba", "Trebuchet MS");

  const podiumSlots = [
    { user: topUsers[1], x: 70, y: 145, w: 260, h: 200, rank: 2 },
    { user: topUsers[0], x: 370, y: 125, w: 260, h: 220, rank: 1 },
    { user: topUsers[2], x: 670, y: 145, w: 260, h: 200, rank: 3 }
  ].filter(slot => slot.user);

  for (const slot of podiumSlots) {
    const user = slot.user;

    ctx.fillStyle = "rgba(245,229,186,0.08)";
    drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 18, true, false);

    ctx.strokeStyle = "#f5e5ba";
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, slot.x, slot.y, slot.w, slot.h, 18, false, true);

    ctx.fillStyle = "#f5e5ba";
    ctx.font = "bold 26px Trebuchet MS";
    ctx.fillText(`#${slot.rank}`, slot.x + 20, slot.y + 35);

    const avatar = await Canvas.loadImage(user.avatarUrl);
    ctx.drawImage(avatar, slot.x + 20, slot.y + 55, 78, 78);

    drawFittedText(ctx, user.name, slot.x + 115, slot.y + 88, 125, 23, 15, "#ffffff", "Trebuchet MS", "bold");
    drawFittedText(ctx, `XP : ${user.xp}`, slot.x + 115, slot.y + 122, 125, 19, 13, "#f5e5ba", "Trebuchet MS");
    drawFittedText(ctx, `Level : ${user.level}`, slot.x + 115, slot.y + 150, 125, 19, 13, "#f5e5ba", "Trebuchet MS");
    drawFittedText(ctx, `Member No. : ${user.memberNumber}`, slot.x + 20, slot.y + slot.h - 22, slot.w - 40, 16, 12, "#cfd7ff", "Trebuchet MS");
  }

  const listStartY = 400;
  const rowHeight = 38;

  ctx.fillStyle = "#f5e5ba";
  ctx.font = "bold 28px Trebuchet MS";
  ctx.fillText("Top 10 Ranking", 60, listStartY);

  for (let i = 0; i < topUsers.length; i++) {
    const user = topUsers[i];
    const y = listStartY + 45 + i * rowHeight;

    ctx.strokeStyle = "rgba(245,229,186,0.28)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(60, y + 10);
    ctx.lineTo(940, y + 10);
    ctx.stroke();

    ctx.fillStyle = "#f5e5ba";
    ctx.font = "bold 20px Trebuchet MS";
    ctx.fillText(`#${i + 1}`, 75, y);

    drawFittedText(ctx, user.name, 130, y, 250, 20, 14, "#ffffff", "Trebuchet MS", "bold");
    drawFittedText(ctx, `XP : ${user.xp}`, 450, y, 130, 18, 13, "#f5e5ba", "Trebuchet MS");
    drawFittedText(ctx, `Level : ${user.level}`, 610, y, 130, 18, 13, "#f5e5ba", "Trebuchet MS");
    drawFittedText(ctx, `Member No. : ${user.memberNumber}`, 760, y, 160, 18, 13, "#cfd7ff", "Trebuchet MS");
  }

  return new AttachmentBuilder(canvas.toBuffer("image/png"), {
    name: "leaderboard-card.png"
  });
}

/* =========================
   SLASH COMMAND REGISTER
========================= */

function buildSlashCommands() {
  return [
    new SlashCommandBuilder()
      .setName("message")
      .setDescription("Kirim pesan biasa lewat bot ke channel tertentu")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addChannelOption(option =>
        option
          .setName("channel")
          .setDescription("Channel tujuan")
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement,
            ChannelType.PublicThread,
            ChannelType.PrivateThread,
            ChannelType.AnnouncementThread
          )
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName("text")
          .setDescription("Pesan yang mau dikirim")
          .setMaxLength(1900)
          .setRequired(true)
      )
      .toJSON(),

    new SlashCommandBuilder()
      .setName("embed")
      .setDescription("Buat embed card lewat bot")
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
      .addChannelOption(option =>
        option
          .setName("channel")
          .setDescription("Channel tujuan")
          .addChannelTypes(
            ChannelType.GuildText,
            ChannelType.GuildAnnouncement,
            ChannelType.PublicThread,
            ChannelType.PrivateThread,
            ChannelType.AnnouncementThread
          )
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName("description")
          .setDescription("Isi utama embed")
          .setMaxLength(3500)
          .setRequired(true)
      )
      .addStringOption(option =>
        option
          .setName("title")
          .setDescription("Judul embed")
          .setMaxLength(256)
          .setRequired(false)
      )
      .addStringOption(option =>
        option
          .setName("color")
          .setDescription("Warna hex, contoh: #f5e5ba")
          .setMaxLength(7)
          .setRequired(false)
      )
      .addStringOption(option =>
        option
          .setName("image")
          .setDescription("URL gambar/GIF untuk embed")
          .setMaxLength(1000)
          .setRequired(false)
      )
      .addStringOption(option =>
        option
          .setName("footer")
          .setDescription("Footer embed")
          .setMaxLength(2048)
          .setRequired(false)
      )
      .addStringOption(option =>
        option
          .setName("content")
          .setDescription("Teks biasa di atas embed, bisa dipakai untuk mention")
          .setMaxLength(1900)
          .setRequired(false)
      )
      .toJSON()
  ];
}

client.once("clientReady", async () => {
  console.log(`Bot aktif sebagai ${client.user.tag}`);

  const commands = buildSlashCommands();

  try {
    await client.application.commands.set([]);
    console.log("Global slash command lama dibersihkan.");
  } catch (error) {
    console.error("Gagal membersihkan global command:", error);
  }

  for (const [, guild] of client.guilds.cache) {
    try {
      await guild.commands.set(commands);
      console.log(`Slash command /message dan /embed berhasil didaftarkan di ${guild.name}.`);
    } catch (error) {
      console.error(`Gagal register command di ${guild.name}:`, error);
    }
  }
});

/* =========================
   MEMBER JOIN
========================= */

client.on("guildMemberAdd", async (member) => {
  try {
    console.log(`JOIN: ${member.user.tag}`);

    const comeGoChannel = findChannel(member.guild, CHANNELS.COME_GO);
    const chatChannel = findChannel(member.guild, CHANNELS.CHAT);

    const button = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId("open_intro_form")
        .setLabel("Introduce")
        .setEmoji("🪪")
        .setStyle(ButtonStyle.Primary)
    );

    const welcomeGif = makeGifAttachment("senko-welcome.gif", "senko-welcome.gif");

    const welcomeEmbed = new EmbedBuilder()
      .setColor(0xf5e5ba)
      .setDescription(
        `Hallo welcome ${member}, kenalin aku **Senko** si rubah pelayan yang baik hati dan imut.\n` +
        `BTW Senko mau kenalan lebih dekat nih, kalau berkenan bisa klik tombol **Introduce** di bawah ` +
        `untuk perkenalan diri ya kak agar kita bisa semakin dekat :3.`
      );

    if (welcomeGif) {
      welcomeEmbed.setImage("attachment://senko-welcome.gif");
    }

    if (chatChannel && (!comeGoChannel || chatChannel.id !== comeGoChannel.id)) {
      await chatChannel.send({
        content: `say hi to our new friend, welcome ${member} !!`,
        allowedMentions: {
          users: [member.id]
        }
      });
    }

    if (!comeGoChannel) return;

    const payload = {
      content: `${member}`,
      embeds: [welcomeEmbed],
      components: [button],
      allowedMentions: {
        users: [member.id]
      }
    };

    if (welcomeGif) payload.files = [welcomeGif];

    await comeGoChannel.send(payload);
  } catch (error) {
    console.error("Error guildMemberAdd:", error);
  }
});

/* =========================
   MEMBER LEAVE
========================= */

client.on("guildMemberRemove", async (member) => {
  try {
    console.log(`LEAVE: ${member.user ? member.user.tag : member.id}`);

    const comeGoChannel = findChannel(member.guild, CHANNELS.COME_GO);
    if (!comeGoChannel) return;

    const userText = member.user ? `<@${member.user.id}>` : `User ID ${member.id}`;
    const memberCount = member.guild.memberCount;

    const leaveGif = makeGifAttachment("senko-leave.gif", "senko-leave.gif");

    const leaveEmbed = new EmbedBuilder()
      .setColor(0xf5e5ba)
      .setDescription(
        `**${userText}** baru aja pergi dari **${SERVER_DISPLAY_NAME}**.\n` +
        `Senko agak sedih... soalnya malam ini rasanya jadi lebih sepi.\n\n` +
        `Makasih ya udah pernah mampir di sini.\n` +
        `Semoga kamu baik-baik aja di luar sana.\n\n` +
        `👥 Member saat ini: **${memberCount}**`
      );

    if (leaveGif) {
      leaveEmbed.setImage("attachment://senko-leave.gif");
    }

    const payload = {
      embeds: [leaveEmbed]
    };

    if (leaveGif) payload.files = [leaveGif];

    await comeGoChannel.send(payload);
  } catch (error) {
    console.error("Error guildMemberRemove:", error);
  }
});

/* =========================
   MESSAGE / XP / COMMAND
========================= */

client.on("messageCreate", async (message) => {
  try {
    if (message.author.bot) return;
    if (!message.guild) return;

    if (message.content === "!intro") {
      const button = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId("open_intro_form")
          .setLabel("Introduce")
          .setEmoji("🪪")
          .setStyle(ButtonStyle.Primary)
      );

      return message.channel.send({
        content: "Klik tombol ini buat isi introduction card kamu.",
        components: [button]
      });
    }

    if (message.content === "!top") {
      const allGuildMembers = await message.guild.members.fetch();
      const memberNumberMap = buildMemberNumberMap(allGuildMembers);
      const ranking = [];

      for (const [, guildMember] of allGuildMembers) {
        if (guildMember.user.bot) continue;

        const xp = await getGuildXp(message.guild.id, guildMember.user.id);
        if (xp <= 0) continue;

        const level = getLevelFromXp(xp);
        const memberNumber = memberNumberMap.get(guildMember.user.id) || message.guild.memberCount;

        ranking.push({
          userId: guildMember.user.id,
          name: safeText(guildMember.displayName || guildMember.user.username, 20),
          xp,
          level,
          memberNumber,
          avatarUrl: guildMember.user.displayAvatarURL({ extension: "png", size: 256 })
        });
      }

      ranking.sort((a, b) => b.xp - a.xp);

      const top10 = ranking.slice(0, 10);

      if (top10.length === 0) {
        return message.channel.send("Belum ada data leaderboard.");
      }

      const attachment = await createLeaderboardCard(message.guild, top10);

      return message.channel.send({
        content: `🏆 ${SERVER_DISPLAY_NAME} Leaderboard`,
        files: [attachment]
      });
    }

    const oldXp = await getGuildXp(message.guild.id, message.author.id);
    const oldLevel = getLevelFromXp(oldXp);

    const addedXp = Math.floor(Math.random() * 10) + 5;
    const newXp = await addGuildXp(message.guild.id, message.author.id, addedXp);

    const newLevel = getLevelFromXp(newXp);
    const lastSavedLevel = await getGuildLevel(message.guild.id, message.author.id);

    if (newLevel > lastSavedLevel && newLevel > oldLevel) {
      await setGuildLevel(message.guild.id, message.author.id, newLevel);

      const guildMember = await message.guild.members.fetch(message.author.id);
      const attachment = await createLevelUpCard(guildMember, oldLevel, newLevel);

      const levelChannel = findChannel(message.guild, CHANNELS.LEVEL) || message.channel;
      const botMember = message.guild.members.me || await message.guild.members.fetchMe();

      const targetLevelChannel = channelCanSend(levelChannel, botMember)
        ? levelChannel
        : message.channel;

      await targetLevelChannel.send({
        content: `${message.author} has reached level **${newLevel}**. GG!`,
        files: [attachment]
      });
    }
  } catch (error) {
    console.error("Error messageCreate:", error);
  }
});

/* =========================
   INTERACTION / SLASH / INTRO
========================= */

client.on("interactionCreate", async (interaction) => {
  try {
    if (!interaction.guild) {
      if (interaction.isRepliable()) {
        return interaction.reply({
          content: "Command ini cuma bisa dipakai di server.",
          flags: MessageFlags.Ephemeral
        });
      }
      return;
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "message") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.editReply("Kamu butuh permission `Manage Messages` buat pakai command ini.");
      }

      const selectedChannel = interaction.options.getChannel("channel");
      const text = interaction.options.getString("text");

      const targetChannel = await interaction.guild.channels
        .fetch(selectedChannel.id)
        .catch(() => null);

      if (!targetChannel) {
        return interaction.editReply("Aku tidak bisa akses channel itu. Cek permission bot ya.");
      }

      const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe();

      if (!channelCanSend(targetChannel, botMember)) {
        return interaction.editReply(`Aku belum punya izin kirim pesan di ${targetChannel}.`);
      }

      await targetChannel.send({
        content: text,
        allowedMentions: {
          parse: ["users", "roles", "everyone"]
        }
      });

      return interaction.editReply(`Pesan berhasil dikirim ke ${targetChannel}.`);
    }

    if (interaction.isChatInputCommand() && interaction.commandName === "embed") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageMessages)) {
        return interaction.editReply("Kamu butuh permission `Manage Messages` buat pakai command ini.");
      }

      const selectedChannel = interaction.options.getChannel("channel");
      const title = interaction.options.getString("title");
      const description = interaction.options.getString("description");
      const colorInput = interaction.options.getString("color");
      const image = interaction.options.getString("image");
      const footer = interaction.options.getString("footer");
      const content = interaction.options.getString("content");

      const targetChannel = await interaction.guild.channels
        .fetch(selectedChannel.id)
        .catch(() => null);

      if (!targetChannel) {
        return interaction.editReply("Aku tidak bisa akses channel itu.");
      }

      const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe();
      const botPerms = targetChannel.permissionsFor(botMember);

      if (!channelCanSend(targetChannel, botMember)) {
        return interaction.editReply(`Aku belum punya izin kirim embed di ${targetChannel}.`);
      }

      if (!botPerms?.has(PermissionFlagsBits.EmbedLinks)) {
        return interaction.editReply(`Aku belum punya permission Embed Links di ${targetChannel}.`);
      }

      const embed = new EmbedBuilder()
        .setColor(parseEmbedColor(colorInput))
        .setDescription(description);

      if (title) embed.setTitle(title);
      if (footer) embed.setFooter({ text: footer });

      if (image) {
        if (!isValidUrl(image)) {
          return interaction.editReply("URL image tidak valid. Pakai link gambar/GIF yang benar ya.");
        }

        embed.setImage(image);
      }

      await targetChannel.send({
        content: content || null,
        embeds: [embed],
        allowedMentions: {
          parse: ["users", "roles", "everyone"]
        }
      });

      return interaction.editReply(`Embed berhasil dikirim ke ${targetChannel}.`);
    }

    if (interaction.isButton() && interaction.customId === "open_intro_form") {
      const modal = new ModalBuilder()
        .setCustomId("intro_modal")
        .setTitle("Introduce");

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("nama")
            .setLabel("Name")
            .setPlaceholder("Masukkan nama kamu")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("birthday")
            .setLabel("Birthday")
            .setPlaceholder("Contoh: 14 Februari 2008")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("pronoun")
            .setLabel("Pronoun")
            .setPlaceholder("Contoh: he/him, she/her")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("zodiacmbti")
            .setLabel("Zodiac - MBTI")
            .setPlaceholder("Contoh: Aquarius - INTP")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId("regional")
            .setLabel("Regional")
            .setPlaceholder("Masukkan asal daerah / kota kamu")
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
        )
      );

      return interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId === "intro_modal") {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const name = safeText(interaction.fields.getTextInputValue("nama"), 28);
      const birthday = safeText(interaction.fields.getTextInputValue("birthday"), 26);
      const pronoun = safeText(interaction.fields.getTextInputValue("pronoun"), 22);
      const zodiacMbti = safeText(interaction.fields.getTextInputValue("zodiacmbti"), 28);
      const regional = safeText(interaction.fields.getTextInputValue("regional"), 24);

      const introChannel = findChannel(interaction.guild, CHANNELS.INTRO);

      if (!introChannel) {
        return interaction.editReply("Channel intro belum ketemu. Cek nama channel di config ya.");
      }

      const botMember = interaction.guild.members.me || await interaction.guild.members.fetchMe();
      const introPerms = introChannel.permissionsFor(botMember);

      if (
        !introPerms?.has(PermissionFlagsBits.ViewChannel) ||
        !introPerms.has(PermissionFlagsBits.SendMessages) ||
        !introPerms.has(PermissionFlagsBits.AttachFiles)
      ) {
        return interaction.editReply("Aku belum punya permission lengkap di channel intro. Butuh View Channel, Send Messages, dan Attach Files.");
      }

      const memberNumber = await getMemberNumber(interaction.guild, interaction.user.id);

      const attachment = await createIntroCard(
        interaction,
        { name, birthday, pronoun, zodiacMbti, regional },
        memberNumber
      );

      await introChannel.send({
        content: `🪪 Introduction dari ${interaction.user}`,
        files: [attachment]
      });

      await interaction.editReply("Introduction kamu berhasil dikirim!");
    }
  } catch (error) {
    console.error("Error interactionCreate:", error);

    try {
      if (interaction.deferred || interaction.replied) {
        await interaction.editReply("Ada error saat proses command/intro. Cek terminal bot ya.");
      } else {
        await interaction.reply({
          content: "Ada error saat proses command/intro. Cek terminal bot ya.",
          flags: MessageFlags.Ephemeral
        });
      }
    } catch (replyError) {
      console.error("Error saat kirim pesan error:", replyError);
    }
  }
});

/* =========================
   VOICE XP
========================= */

const voiceTimers = new Map();

client.on("voiceStateUpdate", (oldState, newState) => {
  const userId = newState.id;
  const guildId = newState.guild.id;

  if (!oldState.channel && newState.channel) {
    const interval = setInterval(async () => {
      await addGuildXp(guildId, userId, 5);
    }, 60000);

    voiceTimers.set(`${guildId}_${userId}`, interval);
  }

  if (oldState.channel && !newState.channel) {
    const key = `${guildId}_${userId}`;
    const interval = voiceTimers.get(key);

    if (interval) {
      clearInterval(interval);
      voiceTimers.delete(key);
    }
  }
});

client.login(process.env.DISCORD_TOKEN);