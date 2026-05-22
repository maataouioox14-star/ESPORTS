const {
  Client,
  GatewayIntentBits,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  EmbedBuilder,
  SlashCommandBuilder,
  REST,
  Routes,
} = require('discord.js');
const fs   = require('fs');
const path = require('path');
require('dotenv').config();

// ─── JSON "DATABASE" ──────────────────────────────────────────────────────────
// Stores everything in tournaments.json — no installation, no compilation.
const DB_FILE = path.join(__dirname, 'tournaments.json');

function loadDB() {
  if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, JSON.stringify({ registrations: [] }));
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}
function saveDB(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

// Helpers
function getAll(guildId) {
  return loadDB().registrations.filter(r => r.guildId === guildId);
}
function getByUser(userId, guildId) {
  return loadDB().registrations.find(r => r.discordUserId === userId && r.guildId === guildId);
}
function getByName(teamName, guildId) {
  return loadDB().registrations.find(
    r => r.teamName.toLowerCase() === teamName.toLowerCase() && r.guildId === guildId
  );
}
function insertTeam(team) {
  const db = loadDB();
  db.registrations.push({ ...team, registeredAt: new Date().toISOString() });
  saveDB(db);
}
function deleteTeam(teamName, guildId) {
  const db = loadDB();
  const before = db.registrations.length;
  db.registrations = db.registrations.filter(
    r => !(r.teamName.toLowerCase() === teamName.toLowerCase() && r.guildId === guildId)
  );
  saveDB(db);
  return db.registrations.length < before; // true if something was deleted
}

// ─── PENDING LOGO UPLOADS ─────────────────────────────────────────────────────
const pendingLogos = new Map();

// ─── CLIENT ───────────────────────────────────────────────────────────────────
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

// ─── SLASH COMMANDS ───────────────────────────────────────────────────────────
const commands = [
  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('📋 Post the tournament registration panel in this channel')
    .setDefaultMemberPermissions('8'),
  new SlashCommandBuilder()
    .setName('registrations')
    .setDescription('📊 View all registered teams')
    .setDefaultMemberPermissions('8'),
  new SlashCommandBuilder()
    .setName('remove-team')
    .setDescription('🗑️ Remove a team from the tournament')
    .setDefaultMemberPermissions('8')
    .addStringOption(opt =>
      opt.setName('team').setDescription('Exact team name to remove').setRequired(true)
    ),
  new SlashCommandBuilder()
    .setName('my-team')
    .setDescription('🏅 View your registered team'),
].map(cmd => cmd.toJSON());

// ─── READY ────────────────────────────────────────────────────────────────────
client.once('ready', async () => {
  console.log(`✅  Bot online as ${client.user.tag}`);
  const rest = new REST({ version: '10' }).setToken(process.env.BOT_TOKEN);
  try {
    await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
    console.log('✅  Slash commands registered globally');
  } catch (err) {
    console.error('❌  Failed to register commands:', err);
  }
});

// ─── HELPERS ──────────────────────────────────────────────────────────────────
function buildConfirmationEmbed(teamName, players, logoUrl, userId) {
  const embed = new EmbedBuilder()
    .setTitle('✅ Team Registered!')
    .setDescription(`**${teamName}** is officially in the tournament! ⚔️`)
    .addFields(
      { name: '👥 Roster', value: players.map(p => `• ${p}`).join('\n') },
      { name: '👤 Captain', value: `<@${userId}>` }
    )
    .setColor(0x57F287)
    .setTimestamp()
    .setFooter({ text: 'Use /my-team to view your registration anytime' });
  if (logoUrl) { try { embed.setThumbnail(logoUrl); } catch {} }
  return embed;
}

// ─── MESSAGE LISTENER (photo uploads) ────────────────────────────────────────
client.on('messageCreate', async (message) => {
  try {
    if (message.author.bot) return;
    const pending = pendingLogos.get(message.author.id);
    if (!pending) return;
    if (message.channelId !== pending.channelId || message.guildId !== pending.guildId) return;

    const attachment = message.attachments.first();
    if (!attachment) return;

    if (!attachment.contentType?.startsWith('image/')) {
      await message.reply({ content: '❌ Please upload an image file (PNG, JPG, GIF).' }).catch(() => {});
      return;
    }

    clearTimeout(pending.timeout);
    pendingLogos.delete(message.author.id);

    const fileName = attachment.name || 'logo.png';

    // Build the embed — use attachment:// so discord re-hosts the file permanently
    const embed = new EmbedBuilder()
      .setTitle('✅ Team Registered!')
      .setDescription(`**${pending.teamName}** is officially in the tournament! ⚔️`)
      .addFields(
        { name: '👥 Roster', value: pending.players.map(p => `• ${p}`).join('\n') },
        { name: '👤 Captain', value: `<@${message.author.id}>` }
      )
      .setImage('attachment://' + fileName)
      .setColor(0x57F287)
      .setTimestamp()
      .setFooter({ text: 'Use /my-team to view your registration anytime' });

    // Edit the private prompt message
    await pending.waitMsg.edit({ content: '✅ Registration complete!', embeds: [], components: [] }).catch(() => {});

    // Delete the user's upload message
    await message.delete().catch(() => {});

    // Send public confirmation — pass the attachment object directly so discord.js re-uploads it
    const sentMsg = await message.channel.send({
      embeds: [embed],
      files: [attachment],
    });

    // Grab the permanent URL from the bot's own message
    const permanentUrl = sentMsg.attachments.first()?.url || attachment.url;

    insertTeam({
      teamName:      pending.teamName,
      players:       pending.players,
      logoUrl:       permanentUrl,
      discordTag:    pending.userTag,
      discordUserId: message.author.id,
      guildId:       pending.guildId,
    });

  } catch (err) {
    console.error('Logo upload error:', err);
    // Try to notify the user something went wrong
    try {
      const pending = pendingLogos.get(message.author.id);
      if (pending) {
        await pending.waitMsg.edit({ content: '❌ Something went wrong processing your logo. Please try registering again.', embeds: [], components: [] }).catch(() => {});
        clearTimeout(pending.timeout);
        pendingLogos.delete(message.author.id);
      }
    } catch {}
  }
});

// ─── INTERACTIONS ─────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  try {

    // ── /setup ──────────────────────────────────────────────────────────────
    if (interaction.isChatInputCommand() && interaction.commandName === 'setup') {
      const embed = new EmbedBuilder()
        .setTitle('🏆 Tournament Registration')
        .setDescription(
          '> Click the button below to register your team!\n\n' +
          '**You\'ll fill in:**\n' +
          '🔹 Team Name\n' +
          '🔹 Player 1 — Player 4\n' +
          '🔹 Team Logo *(uploaded as a photo)*\n\n' +
          '*One registration per Discord account.*'
        )
        .setColor(0x5865F2)
        .setFooter({ text: '⚔️ Good luck to all teams!' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('open_registration')
          .setLabel('📝  Register Your Team')
          .setStyle(ButtonStyle.Primary)
      );

      await interaction.reply({ content: '✅ Panel posted!', ephemeral: true });
      await interaction.channel.send({ embeds: [embed], components: [row] });
    }

    // ── /registrations ──────────────────────────────────────────────────────
    if (interaction.isChatInputCommand() && interaction.commandName === 'registrations') {
      const rows = getAll(interaction.guildId);
      if (rows.length === 0) {
        return interaction.reply({ content: '📭 No teams registered yet.', ephemeral: true });
      }

      const embeds = [];
      let desc = '';
      let count = 0;
      for (const r of rows) {
        count++;
        const roster = r.players.map(p => `• ${p}`).join('\n');
        const ts = Math.floor(new Date(r.registeredAt).getTime() / 1000);
        const entry = `**${count}. ${r.teamName}**\n${roster}\n*by <@${r.discordUserId}> — <t:${ts}:R>*\n\n`;
        if (desc.length + entry.length > 3800) {
          embeds.push(new EmbedBuilder().setDescription(desc).setColor(0x5865F2));
          desc = entry;
        } else {
          desc += entry;
        }
      }
      if (desc) embeds.push(new EmbedBuilder().setDescription(desc).setColor(0x5865F2));
      embeds[0].setTitle(`🏆 Registered Teams — ${rows.length} total`);

      await interaction.reply({ embeds: [embeds[0]], ephemeral: true });
      for (let i = 1; i < embeds.length; i++) {
        await interaction.followUp({ embeds: [embeds[i]], ephemeral: true });
      }
    }

    // ── /remove-team ────────────────────────────────────────────────────────
    if (interaction.isChatInputCommand() && interaction.commandName === 'remove-team') {
      const teamName = interaction.options.getString('team');
      const deleted = deleteTeam(teamName, interaction.guildId);
      if (!deleted) {
        return interaction.reply({ content: `❌ No team found named **${teamName}**.`, ephemeral: true });
      }
      await interaction.reply({ content: `✅ **${teamName}** removed from the tournament.`, ephemeral: true });
    }

    // ── /my-team ────────────────────────────────────────────────────────────
    if (interaction.isChatInputCommand() && interaction.commandName === 'my-team') {
      const row = getByUser(interaction.user.id, interaction.guildId);
      if (!row) {
        return interaction.reply({
          content: '❌ You haven\'t registered a team yet. Click the **Register** button!',
          ephemeral: true,
        });
      }
      const ts = Math.floor(new Date(row.registeredAt).getTime() / 1000);
      const embed = new EmbedBuilder()
        .setTitle(`🏅 ${row.teamName}`)
        .addFields(
          { name: '👥 Roster', value: row.players.map(p => `• ${p}`).join('\n') },
          { name: '📅 Registered', value: `<t:${ts}:F>` }
        )
        .setColor(0x5865F2)
        .setFooter({ text: `Registered by ${row.discordTag}` });
      if (row.logoUrl) { try { embed.setThumbnail(row.logoUrl); } catch {} }
      await interaction.reply({ embeds: [embed], ephemeral: true });
    }

    // ── BUTTON: open registration modal ─────────────────────────────────────
    if (interaction.isButton() && interaction.customId === 'open_registration') {
      if (getByUser(interaction.user.id, interaction.guildId)) {
        return interaction.reply({
          content: '⚠️ You already registered a team! Use `/my-team` to view it.',
          ephemeral: true,
        });
      }
      if (pendingLogos.has(interaction.user.id)) {
        return interaction.reply({
          content: '⏳ You have a pending registration — please upload your logo in this channel, or click **Skip Logo**.',
          ephemeral: true,
        });
      }

      const modal = new ModalBuilder()
        .setCustomId('registration_modal')
        .setTitle('🏆 Team Registration (1/2)');

      modal.addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('team_name').setLabel('Team Name')
            .setStyle(TextInputStyle.Short).setPlaceholder('e.g. The Dream Team')
            .setRequired(true).setMinLength(2).setMaxLength(50)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('player1').setLabel('Player 1')
            .setStyle(TextInputStyle.Short).setPlaceholder('Username or full name')
            .setRequired(true).setMaxLength(50)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('player2').setLabel('Player 2')
            .setStyle(TextInputStyle.Short).setPlaceholder('Username or full name')
            .setRequired(true).setMaxLength(50)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('player3').setLabel('Player 3')
            .setStyle(TextInputStyle.Short).setPlaceholder('Username or full name')
            .setRequired(true).setMaxLength(50)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder().setCustomId('player4').setLabel('Player 4')
            .setStyle(TextInputStyle.Short).setPlaceholder('Username or full name')
            .setRequired(true).setMaxLength(50)
        )
      );
      await interaction.showModal(modal);
    }

    // ── BUTTON: skip logo ────────────────────────────────────────────────────
    if (interaction.isButton() && interaction.customId === 'skip_logo') {
      const pending = pendingLogos.get(interaction.user.id);
      if (!pending) {
        return interaction.reply({ content: '❌ No pending registration found.', ephemeral: true });
      }
      clearTimeout(pending.timeout);
      pendingLogos.delete(interaction.user.id);

      insertTeam({
        teamName:      pending.teamName,
        players:       pending.players,
        logoUrl:       null,
        discordTag:    interaction.user.tag,
        discordUserId: interaction.user.id,
        guildId:       pending.guildId,
      });

      const embed = buildConfirmationEmbed(pending.teamName, pending.players, null, interaction.user.id);
      await interaction.update({ content: null, embeds: [embed], components: [] });
      await interaction.channel.send({ embeds: [embed] });
    }

    // ── MODAL SUBMIT ────────────────────────────────────────────────────────
    if (interaction.isModalSubmit() && interaction.customId === 'registration_modal') {
      const teamName = interaction.fields.getTextInputValue('team_name').trim();
      const players = [
        interaction.fields.getTextInputValue('player1').trim(),
        interaction.fields.getTextInputValue('player2').trim(),
        interaction.fields.getTextInputValue('player3').trim(),
        interaction.fields.getTextInputValue('player4').trim(),
      ];

      if (getByName(teamName, interaction.guildId)) {
        return interaction.reply({
          content: `❌ A team named **${teamName}** is already registered! Choose a different name.`,
          ephemeral: true,
        });
      }

      const uploadEmbed = new EmbedBuilder()
        .setTitle('📸 Upload Your Team Logo (2/2)')
        .setDescription(
          `Team **${teamName}** is almost registered!\n\n` +
          '**Send your team logo as an image in this channel.**\n' +
          'PNG, JPG, or GIF — max 8MB.\n\n' +
          '⏳ You have **5 minutes** before this expires.\n' +
          '*Click "Skip Logo" if you don\'t have one.*'
        )
        .setColor(0xFEE75C);

      const skipRow = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId('skip_logo')
          .setLabel('Skip Logo')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.reply({ embeds: [uploadEmbed], components: [skipRow], ephemeral: true });
      const waitMsg = await interaction.fetchReply();

      const timeout = setTimeout(async () => {
        if (pendingLogos.has(interaction.user.id)) {
          pendingLogos.delete(interaction.user.id);
          await waitMsg.edit({
            content: '⌛ Registration timed out. Please click the Register button again.',
            embeds: [], components: [],
          }).catch(() => {});
        }
      }, 5 * 60 * 1000);

      pendingLogos.set(interaction.user.id, {
        teamName, players,
        guildId:   interaction.guildId,
        channelId: interaction.channelId,
        userTag:   interaction.user.tag,
        waitMsg,
        timeout,
      });
    }

  } catch (err) {
    console.error('Interaction error:', err);
    const msg = { content: '❌ Something went wrong. Please try again.', ephemeral: true };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(msg).catch(() => {});
    } else {
      await interaction.reply(msg).catch(() => {});
    }
  }
});

// ─── LOGIN ────────────────────────────────────────────────────────────────────
client.login(process.env.BOT_TOKEN);
