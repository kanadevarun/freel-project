import { useState } from 'react';
import PropTypes from 'prop-types';
import { Check, Copy } from 'lucide-react';
import { REGIONS } from './regions';
import './directory.css';

function CopyCode({ code }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the code is still visible to select */
    }
  };
  return (
    <button type="button" className={`dir-copy${copied ? ' is-copied' : ''}`} onClick={copy} aria-label={copied ? `${code} copied` : `Copy ${code}`}>
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    </button>
  );
}

CopyCode.propTypes = { code: PropTypes.string.isRequired };

/**
 * Airport and port directories as code tiles grouped by region.
 * tile(row) returns { key, code, prefix?, alt?, title, sub, tag? }:
 * prefix is drawn lighter in front of the code (the country part of a UN/LOCODE).
 */
export default function DirectoryGrid({ rows, tile }) {
  const groups = REGIONS.map((r) => ({ ...r, rows: rows.filter((row) => row.region === r.id) })).filter((g) => g.rows.length);
  return (
    <div className="dir-groups">
      {groups.map((g) => (
        <section key={g.id} className="dir-group" aria-labelledby={`dir-${g.id}`}>
          <h3 id={`dir-${g.id}`} className="dir-group-title">
            {g.label} <span>{g.rows.length}</span>
          </h3>
          <ul className="dir-grid">
            {g.rows.map((row) => {
              const t = tile(row);
              return (
                <li key={t.key} className={`dir-tile${g.id === 'india' ? ' dir-tile--home' : ''}`}>
                  <div className="dir-tile-top">
                    <span className="dir-code">
                      {t.prefix && <span className="dir-code-prefix">{t.prefix}</span>}
                      {t.code}
                    </span>
                    <CopyCode code={`${t.prefix || ''}${t.code}`} />
                  </div>
                  <p className="dir-title">{t.title}</p>
                  <p className="dir-sub">{t.sub}</p>
                  {(t.alt || t.tag) && (
                    <div className="dir-meta">
                      {t.alt && <span className="dir-alt" title={t.altTitle}>{t.alt}</span>}
                      {t.tag && <span className="dir-tag">{t.tag}</span>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

DirectoryGrid.propTypes = {
  rows: PropTypes.arrayOf(PropTypes.shape({ region: PropTypes.string.isRequired })).isRequired,
  tile: PropTypes.func.isRequired,
};
