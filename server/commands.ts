import crypto from 'node:crypto';
import {
  ADMIN_COMMAND_PERMISSIONS,
  getRankPower,
  hasAnyCommandPermission,
  hasStaffPermission,
  isStaffRank,
  isSuperStaffRank,
  type AdminCommandPermission,
  type UserProfile,
  type UserRank,
} from '../src/types/game.ts';
import { store } from './db.ts';

export interface ActiveGiveawayDrop {
  id: string;
  item: { kind: string; id: string; name: string };
  createdBy: string;
  createdAt: number;
  claimedBy?: string;
}

export interface CommandActor {
  username: string;
  rank: UserRank;
  adminPermissions?: AdminCommandPermission[];
  isMaster?: boolean;
}

export interface CommandContext {
  actor: CommandActor;
  source: 'world' | 'market' | 'race' | 'minigame_public' | 'minigame_table' | 'admin_panel';
  worldRoomId?: string;
  raceLobbyId?: string;
  miniGameTableId?: string;
  miniGameKind?: string;
}

export interface CommandActions {
  clearAllChats: () => void;
  broadcastAlert: (text: string, actorName: string) => void;
  kickPlayer: (username: string, reason: string) => boolean;
  pushUserSync: (username: string, pubUser: UserProfile) => void;
  syncLiveWorld: (username: string) => void;
  forcePlayContext: (ctx: CommandContext) => { ok: boolean; message: string };
}

export interface CommandResult {
  handled: boolean;
  ok: boolean;
  feedback: string;
}

let activeGiveawayDrop: ActiveGiveawayDrop | null = null;

function tokenizeArgs(rest: string): string[] {
  const trimmed = rest.trim();
  if (!trimmed) return [];
  if (trimmed.includes(' ')) {
    return trimmed.split(/\s+/).filter(Boolean);
  }
  return trimmed.split('-').filter(Boolean);
}

function parseCommand(rawInput: string): { cmd: string; rest: string } | null {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed.startsWith('/')) return null;
  const body = trimmed.slice(1);
  if (!body) return null;

  const firstSepIdx = body.search(/[\s-]/);
  if (firstSepIdx < 0) {
    return { cmd: body.toLowerCase(), rest: '' };
  }
  const cmd = body.slice(0, firstSepIdx).toLowerCase();
  const rest = body.slice(firstSepIdx + 1);
  return { cmd, rest };
}

function actorHasPerm(actor: CommandActor, perm: AdminCommandPermission): boolean {
  if (actor.isMaster) return true;
  return hasStaffPermission(actor, perm);
}

function canAffectTarget(actor: CommandActor, targetRank: UserRank): boolean {
  if (actor.isMaster || isSuperStaffRank(actor.rank)) return true;
  return getRankPower(actor.rank) > getRankPower(targetRank);
}

const KNOWN_STAFF_COMMANDS = new Set([
  'clear',
  'alert',
  'kick',
  'mute',
  'unmute',
  'give',
  'remove',
  'rewipe',
  'addcoins',
  'removecoins',
  'adddiamonds',
  'removediamonds',
  'play',
  'gc',
  'givetrust',
  'removetrust',
  'givescam',
  'removescam',
  'help',
  'cmds',
]);

export function executeSlashCommand(
  rawText: string,
  ctx: CommandContext,
  actions: CommandActions,
): CommandResult {
  const parsed = parseCommand(rawText);
  if (!parsed) {
    return { handled: false, ok: false, feedback: '' };
  }

  const { cmd, rest } = parsed;

  // Player-accessible giveaway claim command
  if (cmd === 'claim') {
    if (!activeGiveawayDrop || activeGiveawayDrop.claimedBy) {
      return {
        handled: true,
        ok: false,
        feedback: 'No active giveaway drop right now. Wait for a Staff /gc drop!',
      };
    }
    const drop = activeGiveawayDrop;
    const res = store.grantItemToPlayer(ctx.actor.username, drop.item.kind, drop.item.id, 1);
    if ('error' in res) {
      return { handled: true, ok: false, feedback: res.error || 'Failed to claim giveaway.' };
    }
    drop.claimedBy = ctx.actor.username;
    activeGiveawayDrop = null;
    actions.pushUserSync(res.user.username, res.user);
    actions.syncLiveWorld(res.user.username);
    actions.broadcastAlert(
      `🎁 ${res.user.username} (#${res.user.playerId}) claimed the /gc giveaway drop: ${drop.item.name}!`,
      drop.createdBy,
    );
    return {
      handled: true,
      ok: true,
      feedback: `🎉 You claimed ${drop.item.name}!`,
    };
  }

  if (!KNOWN_STAFF_COMMANDS.has(cmd)) {
    return { handled: false, ok: false, feedback: '' };
  }

  const { actor } = ctx;
  if (!actor.isMaster && !isStaffRank(actor.rank) && !hasAnyCommandPermission(actor)) {
    return {
      handled: true,
      ok: false,
      feedback: 'Only authorized Staff or users with granted command permissions can use staff commands.',
    };
  }

  if (cmd === 'help' || cmd === 'cmds') {
    const allowed = actor.isMaster || isSuperStaffRank(actor.rank)
      ? ADMIN_COMMAND_PERMISSIONS.map(p => p.command)
      : ADMIN_COMMAND_PERMISSIONS.filter(p => actorHasPerm(actor, p.key)).map(p => p.command);
    return {
      handled: true,
      ok: true,
      feedback: `Allowed commands (${actor.rank.toUpperCase()}): ${allowed.join(' · ') || 'None'}`,
    };
  }

  if (cmd === 'clear') {
    if (!actorHasPerm(actor, 'clear')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /clear permission.' };
    }
    actions.clearAllChats();
    store.recordAdminAudit('cmd.clear', actor.username, `Executed /clear from ${ctx.source}`);
    return { handled: true, ok: true, feedback: '🧹 Cleared all server chats.' };
  }

  if (cmd === 'alert') {
    if (!actorHasPerm(actor, 'alert')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /alert permission.' };
    }
    const msg = rest.trim().slice(0, 220);
    if (!msg) {
      return { handled: true, ok: false, feedback: 'Usage: /alert-hey or /alert your message' };
    }
    actions.broadcastAlert(msg, actor.username);
    store.recordAdminAudit('cmd.alert', actor.username, `Alert: ${msg}`);
    return { handled: true, ok: true, feedback: `📢 Sent global alert: "${msg}"` };
  }

  if (cmd === 'play') {
    if (!actorHasPerm(actor, 'play')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /play permission.' };
    }
    const playRes = actions.forcePlayContext(ctx);
    store.recordAdminAudit('cmd.play', actor.username, `${playRes.message} (${ctx.source})`);
    return { handled: true, ok: playRes.ok, feedback: playRes.message };
  }

  if (cmd === 'gc') {
    if (!actorHasPerm(actor, 'gc')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /gc permission.' };
    }
    const query = rest.trim();
    if (!query) {
      return { handled: true, ok: false, feedback: 'Usage: /gc-<itemname> (e.g. /gc-crown or /gc-ember)' };
    }
    const found = store.findCatalogItemByQuery(query);
    if (!found) {
      return { handled: true, ok: false, feedback: `Catalog item "${query}" not found.` };
    }
    activeGiveawayDrop = {
      id: crypto.randomBytes(5).toString('hex'),
      item: found,
      createdBy: actor.username,
      createdAt: Date.now(),
    };
    actions.broadcastAlert(
      `🎁 GIFT DROP by ${actor.username}: Item "${found.name}"! Type /claim in chat first to win it!`,
      actor.username,
    );
    store.recordAdminAudit('cmd.gc', actor.username, `Started /gc giveaway for ${found.kind}:${found.id}`);
    return {
      handled: true,
      ok: true,
      feedback: `🎁 Live giveaway started for "${found.name}" — players can type /claim to win!`,
    };
  }

  if (cmd === 'kick') {
    if (!actorHasPerm(actor, 'kick')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /kick permission.' };
    }
    const parts = tokenizeArgs(rest);
    const idArg = parts[0];
    if (!idArg) {
      return { handled: true, ok: false, feedback: 'Usage: /kick <id|username> [reason]' };
    }
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    if (!canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot kick a user of equal or higher rank.' };
    }
    const reason = parts.slice(1).join(' ').trim() || `Kicked by ${actor.username}`;
    const kicked = actions.kickPlayer(target.username, reason);
    store.recordAdminAudit('cmd.kick', actor.username, `Kicked ${target.username} (#${target.playerId}): ${reason}`, target.username);
    return {
      handled: true,
      ok: true,
      feedback: kicked
        ? `👢 Kicked ${target.username} (#${target.playerId}).`
        : `${target.username} (#${target.playerId}) is currently offline.`,
    };
  }

  if (cmd === 'mute' || cmd === 'unmute') {
    if (!actorHasPerm(actor, 'mute')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /mute permission.' };
    }
    const parts = tokenizeArgs(rest);
    const idArg = parts[0];
    if (!idArg) {
      return { handled: true, ok: false, feedback: 'Usage: /mute <id|username>' };
    }
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    if (!canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot mute a user of equal or higher rank.' };
    }
    if ((cmd === 'mute' && !target.muted) || (cmd === 'unmute' && target.muted) || cmd === 'mute') {
      const res = store.toggleMute(target.username);
      if ('error' in res) return { handled: true, ok: false, feedback: res.error || 'Failed to toggle mute.' };
      actions.pushUserSync(res.user.username, res.user);
      actions.syncLiveWorld(res.user.username);
      store.recordAdminAudit('cmd.mute', actor.username, `${res.muted ? 'Muted' : 'Unmuted'} ${target.username}`, target.username);
      return {
        handled: true,
        ok: true,
        feedback: `🔇 ${target.username} (#${target.playerId}) is now ${res.muted ? 'MUTED' : 'UNMUTED'}.`,
      };
    }
    return { handled: true, ok: true, feedback: `${target.username} is already unmuted.` };
  }

  if (cmd === 'rewipe') {
    if (!actorHasPerm(actor, 'rewipe')) {
      return { handled: true, ok: false, feedback: 'Permission denied: you do not have /rewipe permission.' };
    }
    const parts = tokenizeArgs(rest);
    const idArg = parts[0];
    if (!idArg) {
      return { handled: true, ok: false, feedback: 'Usage: /rewipe-<id>' };
    }
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    if (!canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot rewipe a user of equal or higher rank.' };
    }
    const res = store.rewipePlayer(target.username);
    if ('error' in res) return { handled: true, ok: false, feedback: res.error || 'Failed to rewipe player.' };
    actions.pushUserSync(res.user.username, res.user);
    actions.syncLiveWorld(res.user.username);
    store.recordAdminAudit('cmd.rewipe', actor.username, `Rewiped account ${target.username} (#${target.playerId})`, target.username);
    return {
      handled: true,
      ok: true,
      feedback: `♻️ Rewiped account ${target.username} (#${target.playerId}) back to starter state.`,
    };
  }

  if (cmd === 'give' || cmd === 'remove') {
    const isGive = cmd === 'give';
    if (!actorHasPerm(actor, isGive ? 'give' : 'remove')) {
      return { handled: true, ok: false, feedback: `Permission denied: you do not have /${cmd} permission.` };
    }
    const parts = tokenizeArgs(rest);
    if (parts.length < 2) {
      return { handled: true, ok: false, feedback: `Usage: /${cmd}-<id>-<itemname>-<howmuch>` };
    }
    const idArg = parts[0];
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    if (!isGive && !canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot remove items from a user of equal or higher rank.' };
    }

    let qty = 1;
    let itemTokens = parts.slice(1);
    const maybeLast = itemTokens[itemTokens.length - 1];
    if (itemTokens.length >= 2 && /^\d+$/.test(maybeLast)) {
      qty = Math.max(1, Math.min(100, Math.floor(Number(maybeLast))));
      itemTokens = itemTokens.slice(0, -1);
    }
    const itemQuery = itemTokens.join(' ');
    const found = store.findCatalogItemByQuery(itemQuery);
    if (!found) {
      return { handled: true, ok: false, feedback: `Item "${itemQuery}" not found in catalog.` };
    }

    if (isGive) {
      const r = store.grantItemToPlayer(target.username, found.kind, found.id, qty);
      if ('error' in r) return { handled: true, ok: false, feedback: r.error || 'Failed to give item.' };
      actions.pushUserSync(r.user.username, r.user);
      actions.syncLiveWorld(r.user.username);
      store.recordAdminAudit(
        'cmd.give',
        actor.username,
        `Gave ${qty}x ${found.kind}:${found.id} to ${target.username} (#${target.playerId})`,
        target.username,
      );
      return {
        handled: true,
        ok: true,
        feedback: `🎁 Gave ${qty}× ${found.name} (${found.kind}) to ${target.username} (#${target.playerId}).`,
      };
    } else {
      const r = store.revokeItemFromPlayer(target.username, found.kind, found.id, qty);
      if ('error' in r) return { handled: true, ok: false, feedback: r.error || 'Failed to remove item.' };
      actions.pushUserSync(r.user.username, r.user);
      actions.syncLiveWorld(r.user.username);
      store.recordAdminAudit(
        'cmd.remove',
        actor.username,
        `Removed ${r.removed}x ${found.kind}:${found.id} from ${target.username} (#${target.playerId})`,
        target.username,
      );
      return {
        handled: true,
        ok: true,
        feedback: `🗑️ Removed ${r.removed}× ${found.name} from ${target.username} (#${target.playerId}).`,
      };
    }
  }

  if (
    cmd === 'addcoins' ||
    cmd === 'removecoins' ||
    cmd === 'adddiamonds' ||
    cmd === 'removediamonds'
  ) {
    if (!actorHasPerm(actor, cmd)) {
      return { handled: true, ok: false, feedback: `Permission denied: you do not have /${cmd} permission.` };
    }
    const parts = tokenizeArgs(rest);
    const idArg = parts[0];
    const amtRaw = Number(parts[1]);
    if (!idArg || !Number.isFinite(amtRaw) || amtRaw <= 0) {
      return { handled: true, ok: false, feedback: `Usage: /${cmd}-<id>-<howmuch>` };
    }
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    const isRemove = cmd.startsWith('remove');
    if (isRemove && !canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot deduct currency from a user of equal or higher rank.' };
    }
    const isDiamonds = cmd.endsWith('diamonds');
    const maxAmt = isDiamonds ? 1_000_000 : 10_000_000;
    const amount = Math.max(1, Math.min(maxAmt, Math.floor(amtRaw)));
    const delta = isRemove ? -amount : amount;
    const r = store.giveCoins(target.username, isDiamonds ? 0 : delta, isDiamonds ? delta : 0);
    if ('error' in r) return { handled: true, ok: false, feedback: r.error || 'Failed to update balance.' };
    actions.pushUserSync(r.user.username, r.user);
    store.recordAdminAudit(
      `cmd.${cmd}`,
      actor.username,
      `${isRemove ? '-' : '+'}${amount} ${isDiamonds ? 'Diamonds' : 'Coins'} for ${target.username} (#${target.playerId})`,
      target.username,
    );
    return {
      handled: true,
      ok: true,
      feedback: `${isDiamonds ? '💎' : '🪙'} ${isRemove ? 'Removed' : 'Added'} ${amount} ${isDiamonds ? 'Diamonds' : 'Coins'} ${isRemove ? 'from' : 'to'} ${target.username} (#${target.playerId}).`,
    };
  }

  if (
    cmd === 'givetrust' ||
    cmd === 'removetrust' ||
    cmd === 'givescam' ||
    cmd === 'removescam'
  ) {
    const isScam = cmd.endsWith('scam');
    const perm: AdminCommandPermission = isScam ? 'scam' : 'trust';
    if (!actorHasPerm(actor, perm)) {
      return { handled: true, ok: false, feedback: `Permission denied: you do not have /${cmd} permission.` };
    }
    const parts = tokenizeArgs(rest);
    const idArg = parts[0];
    if (!idArg) {
      return { handled: true, ok: false, feedback: `Usage: /${cmd}-<id>-<howmuch>` };
    }
    const target = store.resolvePlayer(idArg);
    if (!target) {
      return { handled: true, ok: false, feedback: `Player "${idArg}" not found.` };
    }
    const amount = parts[1] !== undefined && Number.isFinite(Number(parts[1])) && Number(parts[1]) > 0
      ? Math.max(1, Math.min(10_000, Math.floor(Number(parts[1]))))
      : 1;
    const isRemove = cmd.startsWith('remove');
    if ((isRemove || isScam) && !canAffectTarget(actor, target.rank)) {
      return { handled: true, ok: false, feedback: 'Insufficient rank: cannot adjust trust/scam on a user of equal or higher rank.' };
    }
    const field = isScam ? 'scamPoints' : 'trustPoints';
    const r = store.adjustReputation(target.username, field, isRemove ? -amount : amount);
    if ('error' in r) return { handled: true, ok: false, feedback: r.error || 'Failed to update reputation.' };
    actions.pushUserSync(r.user.username, r.user);
    actions.syncLiveWorld(r.user.username);
    store.recordAdminAudit(
      `cmd.${cmd}`,
      actor.username,
      `${isRemove ? '-' : '+'}${amount} ${isScam ? 'Scam' : 'Trust'} for ${target.username} (#${target.playerId})`,
      target.username,
    );
    return {
      handled: true,
      ok: true,
      feedback: `${isScam ? '⚠️' : '🛡️'} ${target.username} (#${target.playerId}) now has ${r.trustPoints} Trust / ${r.scamPoints} Scam.`,
    };
  }

  return { handled: false, ok: false, feedback: '' };
}
