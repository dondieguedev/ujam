import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { startRegistration } from '@simplewebauthn/browser';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, Input, Table, fmtDate, useAsync, useToast, Async } from '../../ui.jsx';
import { useTheme } from '../../theme.jsx';

export default function Security() {
  const { t } = useTranslation();
  const { refresh } = useAuth();
  const toast = useToast();
  const theme = useTheme();
  const pk = useAsync(() => api.get('/auth/passkeys'), []);
  const ss = useAsync(() => api.get('/auth/sessions'), []);
  const [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.name === 'NotAllowedError' ? t('common.cancel') + '.' : e.message); } setBusy(false); };

  const add = () => run(async () => {
    const opts = await api.post('/auth/passkey/register/options');
    const response = await startRegistration({ optionsJSON: opts });
    await api.post('/auth/passkey/register/verify', { response, name: name || t('member.passkeyNamePlaceholder') });
    setName(''); toast(t('member.addPasskey')); pk.reload(); refresh();
  });

  const THEMES = [
    ['auto', t('footer.themeAuto')],
    ['light', t('footer.themeLight')],
    ['dark', t('footer.themeDark')],
  ];

  return <>
    <h1>{t('member.security')}</h1>
    {err && <Alert kind="err">{err}</Alert>}

    <Card className="mb">
      <h2 style={{ fontSize: 28 }}>{t('member.passkeys')}</h2>
      <p>{t('member.passkeyDesc')}</p>
      {!window.PublicKeyCredential
        ? <Alert kind="warn">{t('member.passkeyNotSupported')}</Alert>
        : <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 260px' }}>
              <Input label={t('member.passkeyName')} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('member.passkeyNamePlaceholder')} />
            </div>
            <Btn busy={busy} onClick={add} style={{ marginBottom: 20 }}>{t('member.addPasskey')}</Btn>
          </div>}
      <Async state={pk} empty={t('member.noPasskeys')}>
        {(d) => <Table rows={d} cols={[
          { label: t('member.device'),   key: 'name' },
          { label: t('member.addedOn'),  render: (r) => fmtDate(r.created_at) },
          { label: t('member.lastUsed'), render: (r) => fmtDate(r.last_used_at) },
          { label: '', actions: true, render: (r) => <Btn small kind="secondary" onClick={async () => { await api.del(`/auth/passkeys/${encodeURIComponent(r.id)}`); pk.reload(); refresh(); }}>{t('common.delete')}</Btn> },
        ]} />}
      </Async>
    </Card>

    <Card className="mb">
      <h2 style={{ fontSize: 28 }}>{t('member.connectedDevices')}</h2>
      <Async state={ss}>
        {(d) => <>
          <Table rows={d} cols={[
            { label: t('member.device'),     render: (r) => <>{r.user_agent?.slice(0, 50) || '-'} {r.current && <b>{t('member.thisDevice')}</b>}</> },
            { label: t('member.method'),     key: 'method' },
            { label: t('member.connectedOn'), render: (r) => fmtDate(r.created_at, true) },
            { label: '', actions: true, render: (r) => !r.current && <Btn small kind="secondary" onClick={async () => { await api.del(`/auth/sessions/${r.id}`); ss.reload(); }}>{t('member.disconnect')}</Btn> },
          ]} />
          <p className="mt">
            <Btn kind="secondary" onClick={async () => { await api.post('/auth/sessions/revoke-others'); toast(t('member.othersDisconnected')); ss.reload(); }}>
              {t('member.disconnectOthers')}
            </Btn>
          </p>
        </>}
      </Async>
    </Card>

    <Card>
      <h2 style={{ fontSize: 28 }}>{t('member.display')}</h2>
      <div className="row">
        {THEMES.map(([k, l]) => (
          <Btn key={k} kind={theme.pref === k ? '' : 'secondary'} onClick={() => { theme.set(k); api.patch('/me', { theme: k }).catch(() => {}); }}>{l}</Btn>
        ))}
      </div>
    </Card>
  </>;
}
