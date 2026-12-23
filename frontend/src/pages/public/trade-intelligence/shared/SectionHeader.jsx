import PropTypes from 'prop-types';

/** Centred section heading used by the calculator and reference pages: pill label, title, subtitle. */
export default function SectionHeader({ icon: Icon, pill, title, subtitle }) {
  return (
    <header className="calc-section-head">
      <span className="calc-pill">
        <Icon size={15} aria-hidden="true" />
        {pill}
      </span>
      <h2 className="calc-section-title">{title}</h2>
      {subtitle && <p className="calc-section-sub">{subtitle}</p>}
    </header>
  );
}

SectionHeader.propTypes = {
  icon: PropTypes.elementType.isRequired,
  pill: PropTypes.string.isRequired,
  title: PropTypes.node.isRequired,
  subtitle: PropTypes.node,
};
