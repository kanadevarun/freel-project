package repository

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"strings"

	"github.com/freel/backend/internal/carrier/domain"
	"github.com/jmoiron/sqlx"
)

// =============================================================================
// ONE Contract Rates Persistence Implementation (Migration 137)
// =============================================================================

// SaveOneContractRates persists one or more ONE contract rate offer records, their container rate details,
// and itemized charges within an atomic transaction. Enforces tenant isolation and upsert semantics.
func (r *mysqlRepository) SaveOneContractRates(ctx context.Context, records []domain.OneContractRateFullRecord) error {
	if len(records) == 0 {
		return nil
	}

	for _, rec := range records {
		if rec.Rate.OrgID <= 0 {
			return errors.New("cannot save contract rate record without valid org_id")
		}
		if strings.TrimSpace(rec.Rate.ContractNumber) == "" {
			return errors.New("cannot save contract rate record without contract_number")
		}
		if strings.TrimSpace(rec.Rate.InquiryID) == "" {
			return errors.New("cannot save contract rate record without inquiry_id")
		}
	}

	tx, err := r.db.BeginTxx(ctx, nil)
	if err != nil {
		return fmt.Errorf("failed to begin transaction: %w", err)
	}
	defer tx.Rollback()

	insertRateQuery := `
		INSERT INTO carrier_one_contract_rates (
			org_id, carrier_integration_id, inquiry_id, carrier_code, carrier_scac,
			group_index, record_index, contract_number, amendment, customer_name,
			named_account, place_of_receipt, place_of_delivery, receive_term, delivery_term,
			cargo_type, transit_time_days, route_note, origin_via, destination_via,
			end_to_end_route, route_type, service_scope, canal, group_commodity_code,
			group_commodity_name, commodities, demurrage_detention, contract_effective_date,
			contract_expiration_date, request_params, raw_response, inquiry_time,
			created_at, updated_at
		) VALUES (
			:org_id, :carrier_integration_id, :inquiry_id, :carrier_code, :carrier_scac,
			:group_index, :record_index, :contract_number, :amendment, :customer_name,
			:named_account, :place_of_receipt, :place_of_delivery, :receive_term, :delivery_term,
			:cargo_type, :transit_time_days, :route_note, :origin_via, :destination_via,
			:end_to_end_route, :route_type, :service_scope, :canal, :group_commodity_code,
			:group_commodity_name, :commodities, :demurrage_detention, :contract_effective_date,
			:contract_expiration_date, :request_params, :raw_response, :inquiry_time,
			NOW(), NOW()
		)
		ON DUPLICATE KEY UPDATE
			carrier_integration_id = VALUES(carrier_integration_id),
			customer_name = VALUES(customer_name),
			named_account = VALUES(named_account),
			place_of_receipt = VALUES(place_of_receipt),
			place_of_delivery = VALUES(place_of_delivery),
			receive_term = VALUES(receive_term),
			delivery_term = VALUES(delivery_term),
			cargo_type = VALUES(cargo_type),
			transit_time_days = VALUES(transit_time_days),
			route_note = VALUES(route_note),
			origin_via = VALUES(origin_via),
			destination_via = VALUES(destination_via),
			end_to_end_route = VALUES(end_to_end_route),
			route_type = VALUES(route_type),
			service_scope = VALUES(service_scope),
			canal = VALUES(canal),
			group_commodity_code = VALUES(group_commodity_code),
			group_commodity_name = VALUES(group_commodity_name),
			commodities = VALUES(commodities),
			demurrage_detention = VALUES(demurrage_detention),
			contract_effective_date = VALUES(contract_effective_date),
			contract_expiration_date = VALUES(contract_expiration_date),
			request_params = VALUES(request_params),
			raw_response = VALUES(raw_response),
			inquiry_time = VALUES(inquiry_time),
			updated_at = NOW()
	`

	insertDetailQuery := `
		INSERT INTO carrier_one_contract_rate_details (
			contract_rate_id, org_id, rating_unit, equipment_type, ocean_freight,
			currency, freight_term, charge_code, rate_effective_date, rate_expiration_date,
			rate_note, created_at
		) VALUES (
			:contract_rate_id, :org_id, :rating_unit, :equipment_type, :ocean_freight,
			:currency, :freight_term, :charge_code, :rate_effective_date, :rate_expiration_date,
			:rate_note, NOW()
		)
		ON DUPLICATE KEY UPDATE
			equipment_type = VALUES(equipment_type),
			ocean_freight = VALUES(ocean_freight),
			currency = VALUES(currency),
			freight_term = VALUES(freight_term),
			charge_code = VALUES(charge_code),
			rate_effective_date = VALUES(rate_effective_date),
			rate_expiration_date = VALUES(rate_expiration_date),
			rate_note = VALUES(rate_note)
	`

	insertChargeQuery := `
		INSERT INTO carrier_one_contract_rate_charges (
			contract_rate_detail_id, contract_rate_id, org_id, charge_category,
			charge_code, charge_amount, currency, exchange_ratio, usd_charge_amount,
			rating_unit, freight_term, inclusive, effective_date, expiration_date,
			note, created_at
		) VALUES (
			:contract_rate_detail_id, :contract_rate_id, :org_id, :charge_category,
			:charge_code, :charge_amount, :currency, :exchange_ratio, :usd_charge_amount,
			:rating_unit, :freight_term, :inclusive, :effective_date, :expiration_date,
			:note, NOW()
		)
	`

	for i := range records {
		rateRec := &records[i].Rate
		res, err := tx.NamedExecContext(ctx, insertRateQuery, rateRec)
		if err != nil {
			return fmt.Errorf("failed to save contract rate record: %w", err)
		}

		rateID, err := res.LastInsertId()
		if err == nil && rateID > 0 {
			rateRec.ID = rateID
		} else if rateRec.ID == 0 {
			var existingID int64
			err := tx.GetContext(ctx, &existingID,
				"SELECT id FROM carrier_one_contract_rates WHERE org_id = ? AND inquiry_id = ? AND group_index = ? AND record_index = ?",
				rateRec.OrgID, rateRec.InquiryID, rateRec.GroupIndex, rateRec.RecordIndex)
			if err == nil {
				rateRec.ID = existingID
			} else {
				return fmt.Errorf("failed to resolve rate record ID: %w", err)
			}
		}

		// Delete stale detail rows (and cascade charges) for this rate record
		_, err = tx.ExecContext(ctx, "DELETE FROM carrier_one_contract_rate_details WHERE contract_rate_id = ? AND org_id = ?", rateRec.ID, rateRec.OrgID)
		if err != nil {
			return fmt.Errorf("failed to clear existing rate details: %w", err)
		}

		for dIdx := range records[i].Details {
			detailRec := &records[i].Details[dIdx].Detail
			detailRec.ContractRateID = rateRec.ID
			detailRec.OrgID = rateRec.OrgID

			dRes, err := tx.NamedExecContext(ctx, insertDetailQuery, detailRec)
			if err != nil {
				return fmt.Errorf("failed to save rate detail (%s): %w", detailRec.RatingUnit, err)
			}

			dID, err := dRes.LastInsertId()
			if err == nil && dID > 0 {
				detailRec.ID = dID
			} else if detailRec.ID == 0 {
				var existingDetailID int64
				err := tx.GetContext(ctx, &existingDetailID,
					"SELECT id FROM carrier_one_contract_rate_details WHERE contract_rate_id = ? AND rating_unit = ? AND org_id = ?",
					rateRec.ID, detailRec.RatingUnit, rateRec.OrgID)
				if err == nil {
					detailRec.ID = existingDetailID
				}
			}

			charges := records[i].Details[dIdx].Charges
			if len(charges) > 0 && detailRec.ID > 0 {
				for cIdx := range charges {
					charges[cIdx].ContractRateDetailID = detailRec.ID
					charges[cIdx].ContractRateID = rateRec.ID
					charges[cIdx].OrgID = rateRec.OrgID
					_, err := tx.NamedExecContext(ctx, insertChargeQuery, &charges[cIdx])
					if err != nil {
						return fmt.Errorf("failed to save rate charge (%s): %w", charges[cIdx].ChargeCode, err)
					}
				}
			}
		}
	}

	return tx.Commit()
}

// GetOneContractRateByID retrieves a complete ONE contract rate record with its details and charges by ID.
func (r *mysqlRepository) GetOneContractRateByID(ctx context.Context, orgID int64, id int64) (*domain.OneContractRateFullRecord, error) {
	var rate domain.OneContractRateDbRecord
	query := `
		SELECT id, org_id, carrier_integration_id, inquiry_id, carrier_code, carrier_scac,
		       group_index, record_index, contract_number, amendment, customer_name,
		       named_account, place_of_receipt, place_of_delivery, receive_term, delivery_term,
		       cargo_type, transit_time_days, route_note, origin_via, destination_via,
		       end_to_end_route, route_type, service_scope, canal, group_commodity_code,
		       group_commodity_name, commodities, demurrage_detention, contract_effective_date,
		       contract_expiration_date, request_params, raw_response, inquiry_time,
		       created_at, updated_at
		FROM carrier_one_contract_rates
		WHERE id = ? AND org_id = ?
	`
	if err := r.db.GetContext(ctx, &rate, query, id, orgID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, ErrNotFound
		}
		return nil, fmt.Errorf("failed to get ONE contract rate %d: %w", id, err)
	}

	detailsQuery := `
		SELECT id, contract_rate_id, org_id, rating_unit, equipment_type, ocean_freight,
		       currency, freight_term, charge_code, rate_effective_date, rate_expiration_date,
		       rate_note, created_at
		FROM carrier_one_contract_rate_details
		WHERE contract_rate_id = ? AND org_id = ?
		ORDER BY id ASC
	`
	var details []domain.OneContractRateDetailDbRecord
	if err := r.db.SelectContext(ctx, &details, detailsQuery, id, orgID); err != nil {
		return nil, fmt.Errorf("failed to get details for rate %d: %w", id, err)
	}

	chargesQuery := `
		SELECT id, contract_rate_detail_id, contract_rate_id, org_id, charge_category,
		       charge_code, charge_amount, currency, exchange_ratio, usd_charge_amount,
		       rating_unit, freight_term, inclusive, effective_date, expiration_date,
		       note, created_at
		FROM carrier_one_contract_rate_charges
		WHERE contract_rate_id = ? AND org_id = ?
		ORDER BY id ASC
	`
	var charges []domain.OneContractRateChargeDbRecord
	if err := r.db.SelectContext(ctx, &charges, chargesQuery, id, orgID); err != nil {
		return nil, fmt.Errorf("failed to get charges for rate %d: %w", id, err)
	}

	chargesByDetail := make(map[int64][]domain.OneContractRateChargeDbRecord)
	for _, c := range charges {
		chargesByDetail[c.ContractRateDetailID] = append(chargesByDetail[c.ContractRateDetailID], c)
	}

	var detailAggs []domain.OneContractRateDetailAggregate
	for _, d := range details {
		detailAggs = append(detailAggs, domain.OneContractRateDetailAggregate{
			Detail:  d,
			Charges: chargesByDetail[d.ID],
		})
	}

	return &domain.OneContractRateFullRecord{
		Rate:    rate,
		Details: detailAggs,
	}, nil
}

// GetOneContractRatesByInquiry retrieves all contract rate records associated with an inquiry ID.
func (r *mysqlRepository) GetOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) ([]domain.OneContractRateFullRecord, error) {
	inqID := strings.TrimSpace(inquiryID)
	if inqID == "" {
		return nil, errors.New("inquiryID is required")
	}

	query := `
		SELECT id, org_id, carrier_integration_id, inquiry_id, carrier_code, carrier_scac,
		       group_index, record_index, contract_number, amendment, customer_name,
		       named_account, place_of_receipt, place_of_delivery, receive_term, delivery_term,
		       cargo_type, transit_time_days, route_note, origin_via, destination_via,
		       end_to_end_route, route_type, service_scope, canal, group_commodity_code,
		       group_commodity_name, commodities, demurrage_detention, contract_effective_date,
		       contract_expiration_date, request_params, raw_response, inquiry_time,
		       created_at, updated_at
		FROM carrier_one_contract_rates
		WHERE org_id = ? AND inquiry_id = ?
		ORDER BY group_index ASC, record_index ASC
	`
	var rates []domain.OneContractRateDbRecord
	if err := r.db.SelectContext(ctx, &rates, query, orgID, inqID); err != nil {
		return nil, fmt.Errorf("failed to query rates for inquiry %s: %w", inqID, err)
	}

	if len(rates) == 0 {
		return []domain.OneContractRateFullRecord{}, nil
	}

	rateIDs := make([]int64, len(rates))
	for i, r := range rates {
		rateIDs[i] = r.ID
	}

	detailsQuery, args, err := sqlx.In(`
		SELECT id, contract_rate_id, org_id, rating_unit, equipment_type, ocean_freight,
		       currency, freight_term, charge_code, rate_effective_date, rate_expiration_date,
		       rate_note, created_at
		FROM carrier_one_contract_rate_details
		WHERE contract_rate_id IN (?) AND org_id = ?
		ORDER BY id ASC
	`, rateIDs, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to construct details IN query: %w", err)
	}

	var details []domain.OneContractRateDetailDbRecord
	if err := r.db.SelectContext(ctx, &details, detailsQuery, args...); err != nil {
		return nil, fmt.Errorf("failed to fetch details for inquiry %s: %w", inqID, err)
	}

	chargesQuery, cArgs, err := sqlx.In(`
		SELECT id, contract_rate_detail_id, contract_rate_id, org_id, charge_category,
		       charge_code, charge_amount, currency, exchange_ratio, usd_charge_amount,
		       rating_unit, freight_term, inclusive, effective_date, expiration_date,
		       note, created_at
		FROM carrier_one_contract_rate_charges
		WHERE contract_rate_id IN (?) AND org_id = ?
		ORDER BY id ASC
	`, rateIDs, orgID)
	if err != nil {
		return nil, fmt.Errorf("failed to construct charges IN query: %w", err)
	}

	var charges []domain.OneContractRateChargeDbRecord
	if err := r.db.SelectContext(ctx, &charges, chargesQuery, cArgs...); err != nil {
		return nil, fmt.Errorf("failed to fetch charges for inquiry %s: %w", inqID, err)
	}

	chargesByDetail := make(map[int64][]domain.OneContractRateChargeDbRecord)
	for _, c := range charges {
		chargesByDetail[c.ContractRateDetailID] = append(chargesByDetail[c.ContractRateDetailID], c)
	}

	detailsByRate := make(map[int64][]domain.OneContractRateDetailAggregate)
	for _, d := range details {
		detailsByRate[d.ContractRateID] = append(detailsByRate[d.ContractRateID], domain.OneContractRateDetailAggregate{
			Detail:  d,
			Charges: chargesByDetail[d.ID],
		})
	}

	fullRecords := make([]domain.OneContractRateFullRecord, len(rates))
	for i, r := range rates {
		fullRecords[i] = domain.OneContractRateFullRecord{
			Rate:    r,
			Details: detailsByRate[r.ID],
		}
	}

	return fullRecords, nil
}

// ListOneContractRates returns a paginated list of ONE contract rate records matching the provided filter.
func (r *mysqlRepository) ListOneContractRates(ctx context.Context, orgID int64, filter domain.OneContractRateFilter) ([]domain.OneContractRateFullRecord, int, error) {
	var conditions []string
	var args []interface{}

	conditions = append(conditions, "org_id = ?")
	args = append(args, orgID)

	if filter.ContractNumber != "" {
		conditions = append(conditions, "contract_number = ?")
		args = append(args, strings.TrimSpace(filter.ContractNumber))
	}
	if filter.PlaceOfReceipt != "" {
		conditions = append(conditions, "place_of_receipt = ?")
		args = append(args, strings.ToUpper(strings.TrimSpace(filter.PlaceOfReceipt)))
	}
	if filter.PlaceOfDelivery != "" {
		conditions = append(conditions, "place_of_delivery = ?")
		args = append(args, strings.ToUpper(strings.TrimSpace(filter.PlaceOfDelivery)))
	}
	if filter.InquiryID != "" {
		conditions = append(conditions, "inquiry_id = ?")
		args = append(args, strings.TrimSpace(filter.InquiryID))
	}
	if filter.ActiveOnly {
		conditions = append(conditions, "(contract_expiration_date IS NULL OR contract_expiration_date >= CURRENT_DATE)")
	}
	if filter.EffectiveDate != nil {
		conditions = append(conditions, "(contract_effective_date IS NULL OR contract_effective_date <= ?)")
		args = append(args, filter.EffectiveDate.Format("2006-01-02"))
	}

	whereClause := strings.Join(conditions, " AND ")

	countQuery := fmt.Sprintf("SELECT COUNT(*) FROM carrier_one_contract_rates WHERE %s", whereClause)
	var total int
	if err := r.db.GetContext(ctx, &total, countQuery, args...); err != nil {
		return nil, 0, fmt.Errorf("failed to count ONE contract rates: %w", err)
	}

	limit := filter.Limit
	if limit <= 0 || limit > 100 {
		limit = 20
	}
	offset := filter.Offset
	if offset < 0 {
		offset = 0
	}

	selectQuery := fmt.Sprintf(`
		SELECT id, org_id, carrier_integration_id, inquiry_id, carrier_code, carrier_scac,
		       group_index, record_index, contract_number, amendment, customer_name,
		       named_account, place_of_receipt, place_of_delivery, receive_term, delivery_term,
		       cargo_type, transit_time_days, route_note, origin_via, destination_via,
		       end_to_end_route, route_type, service_scope, canal, group_commodity_code,
		       group_commodity_name, commodities, demurrage_detention, contract_effective_date,
		       contract_expiration_date, request_params, raw_response, inquiry_time,
		       created_at, updated_at
		FROM carrier_one_contract_rates
		WHERE %s
		ORDER BY inquiry_time DESC, id DESC
		LIMIT ? OFFSET ?
	`, whereClause)

	queryArgs := append(args, limit, offset)

	var rates []domain.OneContractRateDbRecord
	if err := r.db.SelectContext(ctx, &rates, selectQuery, queryArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to list ONE contract rates: %w", err)
	}

	if len(rates) == 0 {
		return []domain.OneContractRateFullRecord{}, total, nil
	}

	rateIDs := make([]int64, len(rates))
	for i, r := range rates {
		rateIDs[i] = r.ID
	}

	detailsQuery, dArgs, err := sqlx.In(`
		SELECT id, contract_rate_id, org_id, rating_unit, equipment_type, ocean_freight,
		       currency, freight_term, charge_code, rate_effective_date, rate_expiration_date,
		       rate_note, created_at
		FROM carrier_one_contract_rate_details
		WHERE contract_rate_id IN (?) AND org_id = ?
		ORDER BY id ASC
	`, rateIDs, orgID)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to construct details IN query: %w", err)
	}

	var details []domain.OneContractRateDetailDbRecord
	if err := r.db.SelectContext(ctx, &details, detailsQuery, dArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to fetch details: %w", err)
	}

	chargesQuery, cArgs, err := sqlx.In(`
		SELECT id, contract_rate_detail_id, contract_rate_id, org_id, charge_category,
		       charge_code, charge_amount, currency, exchange_ratio, usd_charge_amount,
		       rating_unit, freight_term, inclusive, effective_date, expiration_date,
		       note, created_at
		FROM carrier_one_contract_rate_charges
		WHERE contract_rate_id IN (?) AND org_id = ?
		ORDER BY id ASC
	`, rateIDs, orgID)
	if err != nil {
		return nil, 0, fmt.Errorf("failed to construct charges IN query: %w", err)
	}

	var charges []domain.OneContractRateChargeDbRecord
	if err := r.db.SelectContext(ctx, &charges, chargesQuery, cArgs...); err != nil {
		return nil, 0, fmt.Errorf("failed to fetch charges: %w", err)
	}

	chargesByDetail := make(map[int64][]domain.OneContractRateChargeDbRecord)
	for _, c := range charges {
		chargesByDetail[c.ContractRateDetailID] = append(chargesByDetail[c.ContractRateDetailID], c)
	}

	detailsByRate := make(map[int64][]domain.OneContractRateDetailAggregate)
	for _, d := range details {
		detailsByRate[d.ContractRateID] = append(detailsByRate[d.ContractRateID], domain.OneContractRateDetailAggregate{
			Detail:  d,
			Charges: chargesByDetail[d.ID],
		})
	}

	fullRecords := make([]domain.OneContractRateFullRecord, len(rates))
	for i, r := range rates {
		fullRecords[i] = domain.OneContractRateFullRecord{
			Rate:    r,
			Details: detailsByRate[r.ID],
		}
	}

	return fullRecords, total, nil
}

// DeleteOneContractRatesByInquiry deletes all contract rate records associated with an inquiry for an organization.
func (r *mysqlRepository) DeleteOneContractRatesByInquiry(ctx context.Context, orgID int64, inquiryID string) error {
	inqID := strings.TrimSpace(inquiryID)
	if inqID == "" {
		return errors.New("inquiryID is required")
	}

	query := "DELETE FROM carrier_one_contract_rates WHERE org_id = ? AND inquiry_id = ?"
	_, err := r.db.ExecContext(ctx, query, orgID, inqID)
	if err != nil {
		return fmt.Errorf("failed to delete contract rates for inquiry %s: %w", inqID, err)
	}
	return nil
}
