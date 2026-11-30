import { useEffect, useState, useCallback, useRef } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Image from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import Underline from '@tiptap/extension-underline';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { api, qs } from './api.js';
import { Alert, Btn, Field, Input, Modal, Table as UITable, StatusBadge } from './ui.jsx';
import './rte.css'; // ⬅️ CSS de l'éditeur (voir plus bas)

/** Fenêtre de confirmation avec motif (actions sensibles). */
export function ReasonModal({ title, children, label = 'Motif', confirmWord, onSubmit, onClose, danger, submit = 'Confirmer' }) {
  const [reason, setReason] = useState(''), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { await onSubmit(reason, word); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return <Modal title={title} onClose={onClose}>{children}{err && <Alert kind="err">{err}</Alert>}
    <Field label={label}>{(id) => <textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} style={{ minHeight: 96 }} />}</Field>
    {confirmWord && <Input label={`Pour confirmer, saisissez : ${confirmWord}`} value={word} onChange={(e) => setWord(e.target.value)} />}
    <div className="row"><Btn kind={danger ? 'danger' : ''} busy={busy} disabled={reason.trim().length < 3 || (confirmWord && word !== confirmWord)} onClick={go}>{submit}</Btn><Btn kind="secondary" onClick={onClose}>Annuler</Btn></div></Modal>;
}

/** Recherche et choix d'un membre. */
export function MemberPicker({ onPick, status = 'active', placeholder = 'Nom, e-mail, téléphone ou n° UJAM', countryId, territoryId }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [err, setErr] = useState('');
  useEffect(() => {
    if (q.trim().length < 2) { setRows([]); return; }
    const t = setTimeout(() => api.get('/admin/users' + qs({ q, status, countryId, territoryId, limit: 8 }))
      .then((r) => { setRows(r.rows); setErr(''); }).catch((e) => setErr(e.message)), 300);
    return () => clearTimeout(t);
  }, [q, status, countryId, territoryId]);
  return <div>
    <Input label="Rechercher un membre" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />
    {err && <Alert kind="err">{err}</Alert>}
    {rows.length > 0 && <UITable rows={rows} cols={[
      { label: 'Membre', render: (r) => <><b>{r.first_name} {r.last_name}</b><br /><span className="soft small">{r.member_number}</span></> },
      { label: 'Lieu', render: (r) => `${r.territory}, ${r.country}` },
      { label: '', actions: true, render: (r) => <Btn small onClick={() => { onPick(r); setQ(''); setRows([]); }}>Choisir</Btn> },
    ]} />}
  </div>;
}

/* ── Icônes SVG légères ── */
const IcoAlignLeft = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><rect x="0" y="1" width="16" height="2" rx="1"/><rect x="0" y="5" width="11" height="2" rx="1"/><rect x="0" y="9" width="16" height="2" rx="1"/><rect x="0" y="13" width="8" height="2" rx="1"/></svg>;
const IcoAlignCenter = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><rect x="0" y="1" width="16" height="2" rx="1"/><rect x="2.5" y="5" width="11" height="2" rx="1"/><rect x="0" y="9" width="16" height="2" rx="1"/><rect x="4" y="13" width="8" height="2" rx="1"/></svg>;
const IcoAlignRight = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><rect x="0" y="1" width="16" height="2" rx="1"/><rect x="5" y="5" width="11" height="2" rx="1"/><rect x="0" y="9" width="16" height="2" rx="1"/><rect x="8" y="13" width="8" height="2" rx="1"/></svg>;
const IcoAlignJustify = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><rect x="0" y="1" width="16" height="2" rx="1"/><rect x="0" y="5" width="16" height="2" rx="1"/><rect x="0" y="9" width="16" height="2" rx="1"/><rect x="0" y="13" width="16" height="2" rx="1"/></svg>;
const IcoUndo = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M4 7H1l3-3M4 4C6 2 10 2 12 5s1 7-3 8"/></svg>;
const IcoRedo = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="currentColor"><path d="M12 7h3l-3-3m0 0C10 2 6 2 4 5S3 12 7 13"/></svg>;
const IcoLink = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>;
const IcoImage = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/></svg>;
const IcoColor = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>;
const IcoTable = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/></svg>;

/**
 * Éditeur WYSIWYG TipTap - compatible v2 et v3.
 * - Ne réinitialise pas le contenu pendant la frappe (refs)
 * - Tableaux complets (insérer, colonnes, lignes, fusion)
 * - Barre d'outils complète
 */
export function RichText({ value, onChange, onImage, placeholder = 'Écrivez ici…' }) {
  const lastHtml = useRef(value ?? '');
  const isInternal = useRef(false);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] } }),
      Underline,
      TextStyle,
      Color,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Link.configure({ openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener noreferrer', target: '_blank' } }),
      Image.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: value ?? '',
    editorProps: {
      attributes: {
        class: 'rte-prosemirror',
        'data-placeholder': placeholder,
      },
    },
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      lastHtml.current = html;
      isInternal.current = true;
      onChange?.(html);
      queueMicrotask(() => { isInternal.current = false; });
    },
  });

  // Sync externe : uniquement si la valeur vient vraiment du parent (reset, fetch…)
  useEffect(() => {
    if (!editor) return;
    if (value === undefined) return;
    if (isInternal.current) return;
    if (value === lastHtml.current) return;
    // v3 : setContent(value, { emitUpdate: false })  |  v2 : setContent(value, false)
    // On tente la forme objet (v3) et on retombe sur le booléen si besoin.
    try {
      editor.commands.setContent(value ?? '', { emitUpdate: false });
    } catch {
      editor.commands.setContent(value ?? '', false);
    }
    lastHtml.current = value ?? '';
  }, [editor, value]);

  const setLink = useCallback(() => {
    if (!editor) return;
    const prev = editor.getAttributes('link').href ?? '';
    const url = window.prompt('URL du lien :', prev);
    if (url === null) return;
    if (!url) { editor.chain().focus().unsetLink().run(); return; }
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  }, [editor]);

  if (!editor) return null;

  const TB = ({ onClick, active = false, title, disabled = false, children }) => (
    <button type="button" title={title} disabled={disabled}
      className={'rte-btn' + (active ? ' on' : '')}
      onMouseDown={(e) => { e.preventDefault(); onClick(); }}>
      {children}
    </button>
  );

  const headingValue = [1, 2, 3, 4].find((l) => editor.isActive('heading', { level: l }));
  const inTable = editor.isActive('table');

  return (
    <div className="rte-wrap">
      <div className="rte-toolbar">
        {/* Style de texte */}
        <select className="rte-select"
          value={headingValue ? `h${headingValue}` : 'p'}
          onChange={(e) => {
            const v = e.target.value;
            if (v === 'p') editor.chain().focus().setParagraph().run();
            else editor.chain().focus().toggleHeading({ level: Number(v[1]) }).run();
          }}>
          <option value="p">Paragraphe</option>
          <option value="h1">Titre 1</option>
          <option value="h2">Titre 2</option>
          <option value="h3">Titre 3</option>
          <option value="h4">Titre 4</option>
        </select>

        <span className="rte-sep" />

        {/* Formatage */}
        <TB title="Gras (Ctrl+B)" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}><b>G</b></TB>
        <TB title="Italique (Ctrl+I)" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}><i>I</i></TB>
        <TB title="Souligné (Ctrl+U)" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}><u>S</u></TB>
        <TB title="Barré" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}><s>AB</s></TB>
        <TB title="Code inline" active={editor.isActive('code')} onClick={() => editor.chain().focus().toggleCode().run()}>{'</>'}</TB>

        <span className="rte-sep" />

        {/* Couleur */}
        <label className="rte-btn rte-color-btn" title="Couleur du texte">
          <span className="rte-color-label">
            <IcoColor />
            <span className="rte-color-bar" style={{ background: editor.getAttributes('textStyle').color ?? 'var(--link, #0F5C6E)' }} />
          </span>
          <input type="color" defaultValue="#0F5C6E"
            onChange={(e) => editor.chain().focus().setColor(e.target.value).run()} />
        </label>
        <TB title="Effacer la couleur" onClick={() => editor.chain().focus().unsetColor().run()}>×c</TB>

        <span className="rte-sep" />

        {/* Alignement */}
        <TB title="Aligner à gauche" active={editor.isActive({ textAlign: 'left' })} onClick={() => editor.chain().focus().setTextAlign('left').run()}><IcoAlignLeft /></TB>
        <TB title="Centrer" active={editor.isActive({ textAlign: 'center' })} onClick={() => editor.chain().focus().setTextAlign('center').run()}><IcoAlignCenter /></TB>
        <TB title="Aligner à droite" active={editor.isActive({ textAlign: 'right' })} onClick={() => editor.chain().focus().setTextAlign('right').run()}><IcoAlignRight /></TB>
        <TB title="Justifier" active={editor.isActive({ textAlign: 'justify' })} onClick={() => editor.chain().focus().setTextAlign('justify').run()}><IcoAlignJustify /></TB>

        <span className="rte-sep" />

        {/* Listes */}
        <TB title="Liste à puces" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>• -</TB>
        <TB title="Liste numérotée" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>1. -</TB>
        <TB title="Citation" active={editor.isActive('blockquote')} onClick={() => editor.chain().focus().toggleBlockquote().run()}>" "</TB>
        <TB title="Séparateur horizontal" onClick={() => editor.chain().focus().setHorizontalRule().run()}>―</TB>

        <span className="rte-sep" />

        {/* Tableaux */}
        <TB title="Insérer un tableau 3×3" active={inTable}
            onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}>
          <IcoTable />
        </TB>
        {inTable && <>
          <TB title="Colonne avant" onClick={() => editor.chain().focus().addColumnBefore().run()}>←|</TB>
          <TB title="Colonne après" onClick={() => editor.chain().focus().addColumnAfter().run()}>|→</TB>
          <TB title="Supprimer colonne" onClick={() => editor.chain().focus().deleteColumn().run()}>×col</TB>
          <TB title="Ligne avant" onClick={() => editor.chain().focus().addRowBefore().run()}>↑row</TB>
          <TB title="Ligne après" onClick={() => editor.chain().focus().addRowAfter().run()}>↓row</TB>
          <TB title="Supprimer ligne" onClick={() => editor.chain().focus().deleteRow().run()}>×row</TB>
          <TB title="Fusionner cellules" onClick={() => editor.chain().focus().mergeCells().run()}>merge</TB>
          <TB title="Diviser cellule" onClick={() => editor.chain().focus().splitCell().run()}>split</TB>
          <TB title="Basculer entête" onClick={() => editor.chain().focus().toggleHeaderCell().run()}>H</TB>
          <TB title="Supprimer le tableau" onClick={() => editor.chain().focus().deleteTable().run()}>×tab</TB>
        </>}

        <span className="rte-sep" />

        {/* Lien */}
        <TB title="Lien" active={editor.isActive('link')} onClick={setLink}><IcoLink /></TB>

        {/* Image */}
        {onImage && (
          <label className="rte-btn" title="Insérer une image" style={{ cursor: 'pointer' }}>
            <IcoImage />
            <input type="file" accept=".jpg,.jpeg,.png,.webp,.gif" hidden
              onChange={async (e) => {
                const f = e.target.files[0];
                if (!f || !onImage) return;
                try {
                  const url = await onImage(f);
                  if (url) editor.chain().focus().setImage({ src: url }).run();
                } finally { e.target.value = ''; }
              }} />
          </label>
        )}

        <span className="rte-sep" />

        {/* Annuler / Refaire */}
        <TB title="Annuler (Ctrl+Z)" disabled={!editor.can().undo()} onClick={() => editor.chain().focus().undo().run()}><IcoUndo /></TB>
        <TB title="Refaire (Ctrl+Y)" disabled={!editor.can().redo()} onClick={() => editor.chain().focus().redo().run()}><IcoRedo /></TB>
      </div>

      <EditorContent editor={editor} className="rte-content" />
    </div>
  );
}

export const uploadImage = async (file) => {
  const fd = new FormData();
  fd.append('file', file);
  const r = await api.upload('/admin/uploads/image', fd);
  return r.url;
};

export const COUNTRY_LABEL = (c) => c.name;