import React from 'react';
import {
  Box,
  Flame,
  Thermometer,
  ShieldAlert,
  FileSpreadsheet,
  Check,
  X,
  Layers,
} from 'lucide-react';

/**
 * EquipmentCargoSection.jsx
 *
 * Displays equipment profiles and cargo classification rules for the contract offer:
 *  - Supported Container Sizes and ISO Types (40DV, 40HC, 20DV, etc.)
 *  - Non-Operating Reefer (NOR) specifications
 *  - Empty Container & Shipper Owned Container (SOC) policies
 *  - Hazardous Cargo classifications (IMDG classes & substances)
 *  - Temperature setpoints & Refrigeration units
 *  - Commodity Harmonized System (HS) Codes
 */
export default function EquipmentCargoSection({ offer }) {
  if (!offer) return null;

  const specs = Array.isArray(offer.ContainerSpecifications) ? offer.ContainerSpecifications : [];
  const hsCodes = Array.isArray(offer.CommodityHarmonizedSystemCodes) ? offer.CommodityHarmonizedSystemCodes : [];
  const hsExclusions = Array.isArray(offer.CommodityHarmonizedSystemCodesExclusions) ? offer.CommodityHarmonizedSystemCodesExclusions : [];
  const dangerousSubstances = Array.isArray(offer.DangerousCargoSubstances) ? offer.DangerousCargoSubstances : [];
  const dangerousClasses = Array.isArray(offer.DangerousCargoClass) ? offer.DangerousCargoClass : [];

  const hasTempControl = Boolean(
    offer.TemperatureUnit ||
    offer.MinTemperature ||
    offer.MaxTemperature ||
    offer.RefrigerationType
  );

  return (
    <div className="cr-card cr-equipment-card" data-testid="equipment-cargo-section">
      <div className="cr-card-header">
        <div className="cr-card-title-group">
          <div className="cr-card-badge-row">
            <span className="cr-badge cr-badge-equip">EQUIPMENT & CARGO SPECIFICATIONS</span>
            {offer.CargoIsDangerous ? (
              <span className="cr-badge cr-badge-danger" data-testid="badge-dangerous-cargo">
                <Flame size={12} /> HAZARDOUS CARGO (IMDG)
              </span>
            ) : (
              <span className="cr-badge cr-badge-general" data-testid="badge-general-cargo">
                GENERAL MERCHANDISE
              </span>
            )}
          </div>
          <h3 className="cr-card-title">Container Types, Hazardous Classes & Cargo Restrictions</h3>
        </div>
      </div>

      <div className="cr-equipment-grid">
        {/* Sub-Card 1: Container Specifications */}
        <div className="cr-equip-subcard">
          <h4 className="cr-sub-title">
            <Box size={15} />
            <span>Eligible Container Equipment ({specs.length})</span>
          </h4>
          {specs.length > 0 ? (
            <div className="cr-specs-list" data-testid="container-specs-list">
              {specs.map((spec, idx) => (
                <div key={idx} className="cr-spec-item" data-testid={`spec-item-${idx}`}>
                  <div className="cr-spec-code-box">
                    <span className="cr-spec-type">{spec.SizeAndType || 'STANDARD'}</span>
                    {spec.ContainerSizeTypeId && (
                      <span className="cr-spec-id">ID #{spec.ContainerSizeTypeId}</span>
                    )}
                  </div>
                  <div className="cr-spec-attributes">
                    <span className={`cr-attribute-tag ${spec.IsNonOperatingReefer ? 'tag-nor' : ''}`}>
                      {spec.IsNonOperatingReefer ? 'Non-Operating Reefer (NOR)' : 'Standard Dry / Operating'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="cr-empty-subtext">No container specifications restricted by agreement.</p>
          )}

          {/* Operational Container Booleans */}
          <div className="cr-bool-status-row">
            <div className="cr-bool-status">
              <span className="cr-bool-label">Empty Container:</span>
              <span className={`cr-bool-badge ${offer.ContainerIsEmpty ? 'is-true' : 'is-false'}`} data-testid="status-container-empty">
                {offer.ContainerIsEmpty ? <Check size={13} /> : <X size={13} />}
                <span>{offer.ContainerIsEmpty ? 'Yes (Empty Reposition)' : 'No (Laden)'}</span>
              </span>
            </div>

            <div className="cr-bool-status">
              <span className="cr-bool-label">Shipper-Owned (SOC):</span>
              <span className={`cr-bool-badge ${offer.ContainerIsShipperOwned ? 'is-true' : 'is-false'}`} data-testid="status-container-soc">
                {offer.ContainerIsShipperOwned ? <Check size={13} /> : <X size={13} />}
                <span>{offer.ContainerIsShipperOwned ? 'Yes (SOC)' : 'No (Carrier Owned)'}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Sub-Card 2: Commodity & Hazardous Classifications */}
        <div className="cr-equip-subcard">
          <h4 className="cr-sub-title">
            <ShieldAlert size={15} />
            <span>Commodity HS Codes & Hazardous Conditions</span>
          </h4>

          {/* HS Codes */}
          <div className="cr-meta-block">
            <span className="cr-meta-label">Harmonized System (HS) Codes:</span>
            {hsCodes.length > 0 ? (
              <div className="cr-pills-wrap" data-testid="hs-codes-list">
                {hsCodes.map((c, idx) => (
                  <span key={idx} className="cr-hs-badge" data-testid={`hs-code-${idx}`}>
                    HS {c.NomenclatureCode}
                  </span>
                ))}
              </div>
            ) : (
              <span className="cr-meta-value">FAK (Freight All Kinds) / Not restricted</span>
            )}
          </div>

          {/* Exclusions */}
          {hsExclusions.length > 0 && (
            <div className="cr-meta-block">
              <span className="cr-meta-label">Excluded HS Codes:</span>
              <div className="cr-pills-wrap">
                {hsExclusions.map((c, idx) => (
                  <span key={idx} className="cr-hs-badge excluded-hs">
                    Excluded: {c.NomenclatureCode}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Hazardous Details */}
          {offer.CargoIsDangerous && (
            <div className="cr-danger-box" data-testid="hazardous-details-box">
              <div className="cr-danger-header">
                <Flame size={15} />
                <span>IMDG Hazardous Cargo Parameters</span>
              </div>
              {dangerousClasses.length > 0 && (
                <div className="cr-danger-row">
                  <span className="cr-sub-label">Hazard Class:</span>
                  <span className="cr-sub-val">
                    {dangerousClasses.map((d) => d.PrimaryHazardClass).join(', ')}
                  </span>
                </div>
              )}
              {dangerousSubstances.length > 0 && (
                <div className="cr-danger-row">
                  <span className="cr-sub-label">Substances:</span>
                  <span className="cr-sub-val">
                    {dangerousSubstances.map((s) => s.Name).join(', ')}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Temperature Controls */}
          {hasTempControl && (
            <div className="cr-temp-box" data-testid="temp-control-box">
              <div className="cr-temp-header">
                <Thermometer size={15} />
                <span>Reefer Temperature Requirements</span>
              </div>
              <div className="cr-temp-row">
                <span>Unit: {offer.TemperatureUnit || 'CEL'}</span>
                {offer.MinTemperature && <span>Min: {offer.MinTemperature}°</span>}
                {offer.MaxTemperature && <span>Max: {offer.MaxTemperature}°</span>}
                {offer.RefrigerationType && <span>Type: {offer.RefrigerationType}</span>}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

