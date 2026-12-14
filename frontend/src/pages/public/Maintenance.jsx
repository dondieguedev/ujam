import { useSeo } from '../../seo.jsx';

export default function Maintenance() {
  useSeo({ title: 'Site en maintenance', noindex: true });

  return (
    <>
      <style>{`
        .maint-page {
          min-height: 100vh;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          background: var(--ujam-nuit, #07161B);
          color: #fff;
          padding: 24px 16px;
          text-align: center;
          font-family: var(--font-body, sans-serif);
        }
        .maint-logo {
          width: clamp(80px, 20vw, 120px);
          margin-bottom: 32px;
          opacity: .95;
        }
        .maint-title {
          font-size: clamp(22px, 5vw, 36px);
          font-weight: 800;
          color: var(--ujam-or, #C87A1C);
          margin: 0 0 12px;
          line-height: 1.2;
        }
        .maint-sub {
          font-size: clamp(14px, 3vw, 18px);
          color: rgba(255,255,255,.7);
          max-width: 500px;
          line-height: 1.6;
          margin: 0 0 36px;
        }
        .maint-bar {
          width: 60px;
          height: 3px;
          background: var(--ujam-or, #C87A1C);
          border-radius: 2px;
          margin: 0 auto 36px;
        }
        .maint-contact {
          font-size: 14px;
          color: rgba(255,255,255,.5);
        }
        .maint-contact a {
          color: var(--ujam-or, #C87A1C);
          text-decoration: none;
        }
        .maint-footer {
          position: fixed;
          bottom: 0; left: 0; right: 0;
          padding: 12px;
          text-align: center;
          font-size: 12px;
          color: rgba(255,255,255,.25);
          background: rgba(0,0,0,.3);
        }
        @keyframes pulse {
          0%, 100% { opacity: .4; }
          50% { opacity: 1; }
        }
        .maint-dot {
          display: inline-block;
          width: 8px; height: 8px;
          border-radius: 50%;
          background: var(--ujam-or, #C87A1C);
          margin: 0 4px;
          animation: pulse 1.4s ease-in-out infinite;
        }
        .maint-dot:nth-child(2) { animation-delay: .2s; }
        .maint-dot:nth-child(3) { animation-delay: .4s; }
      `}</style>

      <div className="maint-page">
        <img src="/logo.png" alt="UJAM" className="maint-logo" />

        <h1 className="maint-title">Site en maintenance</h1>
        <div className="maint-bar" />

        <p className="maint-sub">
          Le site de l'Union des Jeunes d'Afrique et Madagascar est
          temporairement indisponible pour des travaux de maintenance.
          Nous reviendrons très bientôt.
        </p>

        <div style={{ marginBottom: 32 }}>
          <span className="maint-dot" />
          <span className="maint-dot" />
          <span className="maint-dot" />
        </div>

        <p className="maint-contact">
          Pour toute urgence, contactez-nous :<br />
          <a href="mailto:ujam54@gmail.com">ujam54@gmail.com</a>
        </p>

        <div className="maint-footer">
          UJAM &mdash; Union des Jeunes d&apos;Afrique et Madagascar &copy; {new Date().getFullYear()}
        </div>
      </div>
    </>
  );
}
