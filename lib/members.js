const { scrypt, randomBytes, timingSafeEqual, createHash } = require('node:crypto');
const { promisify } = require('node:util');
const { readFile, writeFile, rename, mkdir } = require('node:fs/promises');
const { dirname } = require('node:path');
const { getSession } = require('./session');
const { isSupabaseConfigured, supabaseRequest } = require('./supabase');
const derive = promisify(scrypt);

const ADMIN_USERNAME = 'wakengwapo';
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{1,29}$/;
const VALID_AVATAR = /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_AVATAR_LEN = 140000;

const seeds = {
  wakengwapo: { username: 'wakengwapo', displayName: 'waken', version: 0, salt: '2d5e7f7a699bbc6e060ec4599d01232342920fe73bde38ce', hash: 'e8c306558371b36553f9ad577415784fb86232d60b31d614f7af0af8c4daf7f29454444ea10d14ce30c4c119b76982fbe940721e6285a17a85a2489d6c18b040', avatarData: null },
  kdumangas: { username: 'kdumangas', displayName: 'kristine', version: 0, salt: '68764bebca03e59ec5481c9c8edee13165e00cc14c18bd38', hash: 'b9be4a553c78ea8f2aa017f8b132c38e3f2486b68072d04b99c9eaf1d1525b7e9584bd2e72617ce53a5f4cf5bf563e4b6e4eb90dc690a868815e0fc3ecb0ee22', avatarData: null },
  cheshe: { username: 'cheshe', displayName: 'cheshe', version: 0, salt: 'b48a77f58e49ff7576e11de34eb5125ed23fd15ef6572dbd', hash: 'b8beef9a3babe93c1d7b5e645866680f828b9366958de51a2abd8bed06b51ca8e3d5d9888572a0a360962cb644aacbaa019d1a1c589d559e1c9feff6bb0d5565', avatarData: null },
  joemme: { username: 'joemme', displayName: 'joemme', version: 0, salt: '74d7b22e22533b349350a8348f7dae95fdb0d32794b6144e', hash: '38a2d095dcdd83d20dc7e1fd79e139e33e218609f58a432c0005eeeb139f1e6a7be9b9db2e0e3f6bfde79cdd728d8be2e73382e10bd26ad03843ef7a3290ce6c', avatarData: null },
  guest: { username: 'guest', displayName: 'guest', version: 0, salt: '511de4c896c7d074f7554fef99ee6b30abfc5a02bc6e4086', hash: 'afcf19a1957ae34e228b18fae23a01f82dfb1dd965179c12dd3bb3a62d4b3c83fae973563a11dc65c09c89e78bbfeae7ac8b4a6db348b1666a9375e83f0d18d8', avatarData: null }
};

const pathFor = username => `members/v2/${username}.json`;
const localFile = username => `${process.env.ACCOUNT_STORE_DIR}/${username}.json`;
const localMode = () => !process.env.VERCEL && !isSupabaseConfigured() && Boolean(process.env.ACCOUNT_STORE_DIR);
const conflict = () => Object.assign(new Error('Your settings changed in another tab. Reopen Settings and try again.'), { status: 409 });
let writes = Promise.resolve();

function isValidAvatar(value) {
  return typeof value === 'string' && value.length > 32 && value.length <= MAX_AVATAR_LEN && VALID_AVATAR.test(value);
}

function fromRow(row) {
  return {
    username: row.username,
    displayName: row.display_name,
    version: row.version === '0' ? 0 : row.version,
    salt: row.salt,
    hash: row.hash,
    avatarData: isValidAvatar(row.avatar_data) ? row.avatar_data : null,
    updatedAt: row.updated_at || null
  };
}

function validate(member, username) {
  if (
    member?.username !== username ||
    typeof member.displayName !== 'string' ||
    !member.displayName.trim() ||
    member.displayName.length > 40 ||
    !/^[a-f0-9]{48}$/.test(member.salt) ||
    !/^[a-f0-9]{128}$/.test(member.hash) ||
    !(member.version === 0 || /^[a-f0-9]{32}$/.test(member.version))
  ) {
    throw new Error('Invalid member record');
  }
  if (member.avatarData !== undefined && member.avatarData !== null && !isValidAvatar(member.avatarData)) {
    member.avatarData = null;
  }
  return member;
}

async function readMember(username) {
  if (typeof username !== 'string' || !USERNAME_PATTERN.test(username)) return null;
  if (isSupabaseConfigured()) {
    const rows = await supabaseRequest(`members?username=eq.${encodeURIComponent(username)}&select=*&limit=1`);
    if (Array.isArray(rows) && rows.length) {
      const row = rows[0];
      return { member: validate(fromRow(row), username), etag: row.updated_at || null };
    }
    if (Object.hasOwn(seeds, username)) return { member: { ...seeds[username] }, etag: null };
    return null;
  }
  if (!Object.hasOwn(seeds, username)) return null;
  if (localMode()) {
    try { const data = await readFile(localFile(username), 'utf8'); return { member: validate(JSON.parse(data), username), etag: createHash('sha256').update(data).digest('hex') }; }
    catch (error) { if (error.code !== 'ENOENT') throw error; return { member: { ...seeds[username] }, etag: null }; }
  }
  const { get } = await import('@vercel/blob');
  const blob = await get(pathFor(username), { access: 'private', useCache: false, abortSignal: AbortSignal.timeout(12000) });
  if (!blob) return { member: { ...seeds[username] }, etag: null };
  const data = await new Response(blob.stream).json();
  return { member: validate(data, username), etag: blob.blob.etag };
}

async function writeMember(member, etag) {
  validate(member, member.username);
  if (isSupabaseConfigured()) {
    const basePayload = {
      username: member.username,
      display_name: member.displayName,
      salt: member.salt,
      hash: member.hash,
      version: String(member.version),
      updated_at: new Date().toISOString()
    };
    const fullPayload = { ...basePayload, avatar_data: isValidAvatar(member.avatarData) ? member.avatarData : null };
    const sendWrite = async body => {
      if (etag) {
        const updated = await supabaseRequest(
          `members?username=eq.${encodeURIComponent(member.username)}&updated_at=eq.${encodeURIComponent(etag)}`,
          { method: 'PATCH', body, headers: { Prefer: 'return=representation' } }
        );
        if (!Array.isArray(updated) || !updated.length) throw conflict();
        return;
      }
      try {
        await supabaseRequest('members', {
          method: 'POST',
          body,
          headers: { Prefer: 'return=minimal' }
        });
      } catch (error) {
        if (error.status === 409) throw conflict();
        throw error;
      }
    };
    try {
      await sendWrite(fullPayload);
    } catch (error) {
      if (/avatar_data/i.test(String(error.message || ''))) {
        await sendWrite(basePayload);
      } else {
        throw error;
      }
    }
    return;
  }
  const data = JSON.stringify(member);
  if (localMode()) {
    const operation = writes.then(async () => {
      const latest = await readMember(member.username);
      if (latest.etag !== etag) throw conflict();
      const file = localFile(member.username);
      await mkdir(dirname(file), { recursive: true });
      const temporary = `${file}.${randomBytes(6).toString('hex')}.tmp`;
      await writeFile(temporary, data, { mode: 0o600 });
      await rename(temporary, file);
    });
    writes = operation.catch(() => {});
    await operation; return;
  }
  const { put, BlobPreconditionFailedError } = await import('@vercel/blob');
  try {
    await put(pathFor(member.username), data, { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: Boolean(etag), ...(etag ? { ifMatch: etag } : {}), abortSignal: AbortSignal.timeout(12000) });
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError || /already exists/i.test(error.message)) throw conflict();
    throw error;
  }
}

async function listMembers() {
  if (isSupabaseConfigured()) {
    const rows = await supabaseRequest('members?select=*&order=updated_at.asc');
    const byName = new Map();
    for (const [uname, seed] of Object.entries(seeds)) {
      byName.set(uname, {
        username: uname,
        displayName: seed.displayName,
        avatar: null,
        isAdmin: uname === ADMIN_USERNAME,
        isSeed: true,
        updatedAt: null
      });
    }
    if (Array.isArray(rows)) {
      for (const row of rows) {
        byName.set(row.username, {
          username: row.username,
          displayName: row.display_name,
          avatar: isValidAvatar(row.avatar_data) ? row.avatar_data : null,
          isAdmin: row.username === ADMIN_USERNAME,
          isSeed: Object.hasOwn(seeds, row.username),
          updatedAt: row.updated_at || null
        });
      }
    }
    return [...byName.values()];
  }
  const list = [];
  for (const uname of Object.keys(seeds)) {
    const rec = await readMember(uname);
    if (rec?.member) {
      list.push({
        username: rec.member.username,
        displayName: rec.member.displayName,
        avatar: isValidAvatar(rec.member.avatarData) ? rec.member.avatarData : null,
        isAdmin: rec.member.username === ADMIN_USERNAME,
        isSeed: true,
        updatedAt: null
      });
    }
  }
  return list;
}

async function deleteMember(username) {
  if (!isSupabaseConfigured()) {
    throw Object.assign(new Error('Supabase is required to delete accounts.'), { status: 503 });
  }
  if (username === ADMIN_USERNAME) {
    throw Object.assign(new Error('The admin account cannot be deleted.'), { status: 400 });
  }
  await supabaseRequest(`members?username=eq.${encodeURIComponent(username)}`, {
    method: 'DELETE',
    headers: { Prefer: 'return=minimal' }
  });
}

async function verifyPassword(password, member) {
  const hash = await derive(password, member.salt, 64);
  return timingSafeEqual(hash, Buffer.from(member.hash, 'hex'));
}

async function passwordRecord(password) {
  const salt = randomBytes(24).toString('hex');
  const hash = (await derive(password, salt, 64)).toString('hex');
  return { salt, hash, version: randomBytes(16).toString('hex') };
}

const publicMember = member => ({
  username: member.username,
  displayName: member.displayName,
  isAdmin: member.username === ADMIN_USERNAME,
  avatar: isValidAvatar(member.avatarData) ? member.avatarData : null
});

async function memberSession(req) {
  const session = getSession(req);
  if (!session) return null;
  const record = await readMember(session.user);
  if (!record || (session.version ?? 0) !== record.member.version) return null;
  return { session, ...record };
}

module.exports = {
  ADMIN_USERNAME,
  USERNAME_PATTERN,
  seeds,
  isValidAvatar,
  readMember,
  writeMember,
  listMembers,
  deleteMember,
  verifyPassword,
  passwordRecord,
  publicMember,
  memberSession
};
