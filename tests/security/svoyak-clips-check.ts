/**
 * Checks the `svoyak-clips` bucket on dev (ADR-031): run with
 * `yarn svoyak:check-clips`, which loads `.env.local`.
 *
 * 1. Uploads a file as the editor does, to an address from the service-role key,
 *    and reads it back as the server does. Then tries what the address must not
 *    allow: a second file, a type or a size the bucket refuses.
 * 2. As a visitor, and as a signed-in host (TEST_ADMIN_EMAIL), both with the
 *    public anon key: tries to upload, ask for an address, overwrite, move,
 *    delete and list.
 * 3. Sends a file of 25 MB in one piece and loads it by its public address.
 *
 * What is stored decides, not the answers: a delete that a policy refuses still
 * returns no error. Everything it wrote is removed at the end.
 *
 * Exit 0 when every check passed, 1 when one failed, 2 when it could not run.
 * Prints no email addresses, keys or upload addresses.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { detectClipType, MAX_CLIP_BYTES } from '@domain/svoyak/clip';
import { SupabaseClipStorage } from '@infrastructure/storage/supabase-clip-storage';

const BUCKET = 'svoyak-clips';
const MP3 = 'audio/mpeg';

/** A valid MP3 frame header, then zeros. */
const mp3Of = (bytes: number): Buffer<ArrayBuffer> => {
  const file = Buffer.alloc(bytes);
  file.set([0xff, 0xfb, 0x90, 0x64]);
  return file;
};

const requireEnv = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

let failures = 0;
const check = (what: string, passed: boolean): void => {
  if (!passed) failures += 1;
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${what}`);
};

const send = (address: string, body: Buffer<ArrayBuffer>, type = MP3) =>
  fetch(address, {
    method: 'PUT',
    headers: { 'content-type': type, 'cache-control': 'max-age=31536000' },
    body,
  });

const signIn = async (
  admin: SupabaseClient,
  user: SupabaseClient
): Promise<void> => {
  const email = requireEnv('TEST_ADMIN_EMAIL');
  const link = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });
  if (link.error) throw new Error(`no sign-in link: ${link.error.message}`);
  const { error } = await user.auth.verifyOtp({
    email,
    token: link.data.properties.email_otp,
    type: 'email',
  });
  if (error) throw new Error(`sign-in failed: ${error.message}`);
  // A refusal must meet a live session, not a token that Storage rejects
  const me = await user.auth.getUser();
  if (me.data.user?.email?.toLowerCase() !== email.toLowerCase()) {
    throw new Error('the session is not the test user');
  }
};

async function main(): Promise<number> {
  const url = requireEnv('NEXT_PUBLIC_SUPABASE_URL');
  const anonKey = requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const noSession = { persistSession: false, autoRefreshToken: false };
  const newClient = (key: string) =>
    createClient(url, key, { auth: noSession });
  const admin = newClient(requireEnv('SUPABASE_SERVICE_ROLE_KEY'));
  const storage = new SupabaseClipStorage();
  const folder = `check-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const pathOf = (name: string) => `${folder}/${name}.mp3`;

  console.log(`project: ${new URL(url).hostname.slice(0, 4)}…`);

  try {
    const planted = pathOf('planted');
    const address = await storage.createUpload(planted);
    check(
      'nothing is there before the upload',
      !(await storage.inspect(planted))
    );
    const first = await send(address, mp3Of(5000));
    check('the address takes a file', first.ok);
    const stored = await storage.inspect(planted);
    check(
      'the server reads its size, type and first 4 KB',
      stored?.bytes === 5000 &&
        stored.contentType === MP3 &&
        stored.head.length === 4096 &&
        detectClipType(stored.head) === MP3
    );

    const isUntouched = async () =>
      (await storage.inspect(planted))?.bytes === 5000;
    const again = await send(address, mp3Of(6000));
    check(`a used address is refused (${again.status})`, !again.ok);
    check('the first file is unchanged', await isUntouched());

    const html = pathOf('html');
    const asHtml = await send(
      await storage.createUpload(html),
      Buffer.from('<script>'),
      'text/html'
    );
    check(`a type outside the list is refused (${asHtml.status})`, !asHtml.ok);
    check('and nothing is stored', !(await storage.inspect(html)));
    const large = pathOf('large');
    const tooLarge = await send(
      await storage.createUpload(large),
      mp3Of(MAX_CLIP_BYTES + 1)
    );
    check(`one byte over 25 MB is refused (${tooLarge.status})`, !tooLarge.ok);
    check('and nothing is stored', !(await storage.inspect(large)));

    const visitor = newClient(anonKey);
    const user = newClient(anonKey);
    await signIn(admin, user);
    for (const [who, client] of [
      ['visitor', visitor],
      ['signed-in host', user],
    ] as const) {
      const files = client.storage.from(BUCKET);
      const attempt = pathOf(`attempt-${who.length}`);
      const moved = pathOf(`moved-${who.length}`);
      const options = { contentType: MP3 };
      await files.upload(attempt, mp3Of(10), options);
      check(`${who}: cannot upload`, !(await storage.inspect(attempt)));
      const signed = await files.createSignedUploadUrl(attempt);
      check(`${who}: gets no upload address`, signed.data === null);
      await files.update(planted, mp3Of(10), options);
      await files.upload(planted, mp3Of(10), { ...options, upsert: true });
      check(`${who}: cannot overwrite`, await isUntouched());
      await files.move(planted, moved);
      check(
        `${who}: cannot move`,
        (await isUntouched()) && !(await storage.inspect(moved))
      );
      await files.remove([planted]);
      check(`${who}: cannot delete`, await isUntouched());
      const lists = [await files.list(), await files.list(folder)];
      check(
        `${who}: sees no file names`,
        lists.every(({ data }) => (data ?? []).length === 0)
      );
    }
    await user.auth.signOut({ scope: 'local' });

    const full = pathOf('full');
    const fullAddress = await storage.createUpload(full);
    const startedAt = Date.now();
    const sent = await send(fullAddress, mp3Of(MAX_CLIP_BYTES));
    const seconds = ((Date.now() - startedAt) / 1000).toFixed(1);
    check(`25 MB in one piece (${sent.status}, ${seconds} s)`, sent.ok);
    const loaded = await fetch(storage.getPublicUrl(full));
    const size = (await loaded.arrayBuffer()).byteLength;
    check('its public address gives all of it', size === MAX_CLIP_BYTES);
    check(
      'with its type, to be kept for a year',
      loaded.headers.get('content-type') === MP3 &&
        (loaded.headers.get('cache-control') ?? '').includes('31536000')
    );
  } finally {
    await storage.removeFolder(`${folder}/`);
    const left = await storage.list(`${folder}/`);
    check('everything is removed again', left.length === 0);
  }

  console.log(failures === 0 ? 'PASS' : `FAIL: ${failures} check(s)`);
  return failures === 0 ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(
      `ERROR: ${error instanceof Error ? error.message : String(error)}`
    );
    process.exit(2);
  }
);
