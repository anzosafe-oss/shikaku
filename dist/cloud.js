/* MyGames, using the same email-and-password sign-in as Number Nova. */
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const game = window.Shikaku;
  const client = window.supabase?.createClient(
    'https://caajrctjlxehhofuwhag.supabase.co',
    'sb_publishable_9MJ6QZaJ13nfuwYJyLZSmA_WAh0Rret',
    {auth: {storageKey: 'ai-games-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false}}
  );
  if (!client) return;

  const table = () => client.from('shikaku_progress');
  const accountButton = byId('account');
  const dialog = byId('account-dialog');
  const form = byId('auth-form');
  const password = byId('auth-password');
  const authMessage = byId('auth-message');
  const reload = byId('cloud-reload');
  const signOut = byId('sign-out');
  const signIn = byId('sign-in');
  const status = text => { byId('cloud-status').textContent = text; };

  let account = null;
  let opening = false;
  let timer;

  function renderAccount(user) {
    accountButton.textContent = user ? 'Cont' : 'Conectare';
    byId('account-label').textContent = user?.email || 'Conectează-te pentru a continua jocul pe alt dispozitiv.';
    form.hidden = Boolean(user);
    signOut.hidden = !user;
    reload.hidden = true;
  }

  function cache(progress) {
    try {
      localStorage.setItem(game.storageKey(progress.user.id), JSON.stringify({
        state: progress.state,
        revision: progress.revision,
        pending: progress.pending
      }));
    } catch {
      return false;
    }
    return true;
  }

  function schedule(delay = 600) {
    clearTimeout(timer);
    timer = setTimeout(flush, delay);
  }

  async function flush() {
    clearTimeout(timer);
    const progress = account;
    if (!progress?.ready || !progress.pending || progress.saving || progress.conflict) return;
    progress.saving = true;
    const state = progress.state;
    const {revision} = progress;
    const row = {
      user_id: progress.user.id,
      game_state: state,
      revision: revision === null ? 0 : revision + 1,
      updated_at: new Date().toISOString()
    };
    status('Se sincronizează…');
    try {
      const request = revision === null
        ? table().insert(row)
        : table().update(row).eq('user_id', progress.user.id).eq('revision', revision);
      const {data, error} = await request.select('revision');
      const saved = data?.[0];
      if (account !== progress) return;
      if (error?.code === '23505' || (!error && !saved)) {
        progress.conflict = true;
        status('Salvarea din cont s-a schimbat. Verifică în Cont.');
        reload.hidden = false;
        return;
      }
      if (error) throw error;
      progress.revision = saved.revision;
      progress.pending = state !== progress.state;
      cache(progress);
      status(progress.pending ? 'Progres în așteptare' : 'Progres salvat în cont');
    } catch {
      if (account !== progress) return;
      status(cache(progress) ? 'Salvat local · sincronizare în așteptare' : 'Sincronizare în așteptare');
    } finally {
      progress.saving = false;
      if (account === progress && progress.pending && !progress.conflict && navigator.onLine) schedule(5000);
    }
  }

  async function openAccount(user, useCloud = false) {
    clearTimeout(timer);
    renderAccount(user);
    if (!user) {
      account = null;
      game.openState('guest', game.readLocal('guest'));
      game.lock(false);
      status('Salvare pe acest dispozitiv');
      return;
    }

    const local = game.readLocal(user.id);
    const progress = {user, state: null, revision: null, pending: false, saving: false, ready: false, conflict: false};
    account = progress;
    game.lock(true);
    status('Se încarcă salvarea…');
    try {
      const {data, error} = await table().select('game_state,revision').eq('user_id', user.id).maybeSingle();
      if (account !== progress) return;
      if (error) throw error;
      const revision = data?.revision ?? null;
      const localPending = Boolean(!useCloud && local?.pending && local.state);
      progress.revision = localPending ? local.revision : revision;
      progress.conflict = localPending && progress.revision !== revision;
      progress.state = localPending ? local.state : data?.game_state ?? local?.state ?? game.readLocal('guest');
      progress.pending = localPending || !data;
      progress.ready = true;
      game.openState(user.id, progress.state);
      progress.state = game.checkpoint();
      cache(progress);
      if (progress.conflict) {
        reload.hidden = false;
        status('Salvarea din cont s-a schimbat. Verifică în Cont.');
      } else {
        status(data && !progress.pending ? 'Progres salvat în cont' : 'Progres în așteptare');
        if (progress.pending) schedule();
      }
    } catch {
      if (account !== progress) return;
      reload.hidden = false;
      if (local?.state) {
        progress.state = local.state;
        progress.revision = local.revision;
        progress.pending = local.pending;
        progress.ready = true;
        game.openState(user.id, local.state);
        status('Salvare locală · cont indisponibil temporar');
      } else {
        status('Salvarea din cont este indisponibilă');
      }
    } finally {
      if (account === progress) game.lock(!progress.ready);
    }
  }

  window.ShikakuCloud = {
    refreshProgress() {
      if (!opening && account?.pending && !account.saving) void flush();
    },
    prepareUpdate(state) {
      if (opening || !account?.ready || account.saving) return false;
      account.state = state;
      return cache(account);
    },
    save(state) {
      if (!account?.ready) return;
      account.state = JSON.parse(JSON.stringify(state));
      account.pending = true;
      const stored = cache(account);
      if (!account.conflict) {
        status(stored ? 'Salvat local · se va sincroniza' : 'Progres în așteptare');
        schedule();
      }
    }
  };

  accountButton.addEventListener('click', () => dialog.showModal());
  byId('account-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    password.value = '';
    authMessage.textContent = '';
  });
  reload.addEventListener('click', async () => {
    if (!account || opening || account.saving) return;
    if (account.pending && !confirm('Vrei să înlocuiești progresul local cu salvarea din cont?')) return;
    await openAccount(account.user, true);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (opening) return;
    opening = true;
    signIn.disabled = true;
    authMessage.textContent = 'Se conectează…';
    try {
      const {data, error} = await client.auth.signInWithPassword({
        email: byId('auth-email').value.trim(), password: password.value
      });
      if (error) throw error;
      await openAccount(data.session.user);
      dialog.close();
    } catch (error) {
      if (error.code === 'invalid_credentials') authMessage.textContent = 'Email sau parolă incorectă.';
      else if (error.code === 'email_not_confirmed') authMessage.textContent = 'Confirmă mai întâi adresa de email.';
      else authMessage.textContent = 'Conectarea nu a reușit. Verifică datele și conexiunea.';
    } finally {
      opening = false;
      signIn.disabled = false;
    }
  });
  signOut.addEventListener('click', async () => {
    if (!account || opening || account.saving) return;
    opening = true;
    signOut.disabled = true;
    try {
      await flush();
      const {error} = await client.auth.signOut({scope: 'local'});
      if (error) throw error;
      await openAccount(null);
      dialog.close();
    } catch {
      authMessage.textContent = 'Deconectarea nu a reușit. Reîncearcă.';
    } finally {
      opening = false;
      signOut.disabled = false;
    }
  });
  addEventListener('online', () => {
    if (account?.pending && account.ready) flush();
    else if (account && !account.ready) openAccount(account.user);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });
  client.auth.onAuthStateChange((event, session) => {
    if (opening || event === 'INITIAL_SESSION') return;
    if (event === 'SIGNED_OUT' && account) setTimeout(() => openAccount(null), 0);
    else if (event === 'SIGNED_IN' && session?.user && session.user.id !== account?.user.id) {
      setTimeout(() => openAccount(session.user), 0);
    }
  });
  game.lock(true);
  client.auth.getSession().then(({data, error}) => {
    if (error) throw error;
    return openAccount(data.session?.user ?? null);
  }).catch(() => {
    status('Salvare pe acest dispozitiv · conectare indisponibilă');
    game.lock(false);
  }).finally(() => { accountButton.disabled = false; });
})();
