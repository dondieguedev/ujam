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
          background: var(--bg);
          color: var(--text);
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
        .maint-bar {
          width: 60px;
          height: 3px;
          background: var(--ujam-or, #C87A1C);
          border-radius: 2px;
          margin: 0 auto 32px;
        }
        .maint-sub {
          font-size: clamp(14px, 3vw, 17px);
          color: var(--text-soft, var(--text));
          max-width: 480px;
          line-height: 1.7;
          margin: 0 0 36px;
          opacity: .8;
        }
        .maint-contact {
          font-size: 14px;
          opacity: .6;
        }
        .maint-contact a {
          color: var(--ujam-or, #C87A1C);
          text-decoration: none;
        }
        .maint-footer {
          position: fixed;
          bottom: 0; left: 0; right: 0;
          padding: 10px;
          text-align: center;
          font-size: 12px;
          opacity: .35;
          border-top: 1px solid var(--border, rgba(0,0,0,.1));
          background: var(--bg);
        }
        @keyframes maint-pulse {
          0%, 100% { opacity: .3; transform: scale(.9); }
          50% { opacity: 1; transform: scale(1); }
        }
        .maint-dot {
          display: inline-block;
          width: 9px; height: 9px;
          border-radius: 50%;
          background: var(--ujam-or, #C87A1C);
          margin: 0 5px;
          animation: maint-pulse 1.4s ease-in-out infinite;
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
          Pour toute urgence :<br />
          <a href="mailto:ujam54@gmail.com">ujam54@gmail.com</a>
        </p>

        <div className="maint-footer">
          UJAM &mdash; Union des Jeunes d&apos;Afrique et Madagascar &copy; {new Date().getFullYear()}
        </div>
      </div>
    </>
  );
}
