package rfq

import (
	"context"
	"sort"
	"time"

	"github.com/freel/backend/internal/air"
	"github.com/freel/backend/internal/rfq/spec"
	"github.com/freel/backend/internal/svcerror"
	"github.com/go-kit/kit/endpoint"
)

// AirOffersResponse is the airline offers for an air RFQ. Simulated is true when
// the offers come from the development simulator and every price is made up.
type AirOffersResponse struct {
	Provider     string      `json:"provider"`
	Simulated    bool        `json:"simulated"`
	ChargeableKg float64     `json:"chargeable_weight_kg"`
	Offers       []air.Offer `json:"offers"`
}

// chargeableKg works out the RFQ's chargeable weight from its cargo lines; 0 when
// no line has a weight or volume.
func chargeableKg(r *spec.RFQ) float64 {
	var kg, cbm float64
	for _, it := range r.Items {
		if it.WeightKG != nil {
			kg += *it.WeightKG
		}
		if it.VolumeCBM != nil {
			cbm += *it.VolumeCBM
		}
	}
	if kg <= 0 && cbm <= 0 {
		return 0
	}
	return air.ChargeableWeightKg(kg, cbm)
}

func airOfferError(msg string) error {
	return &svcerror.ServiceError{Code: svcerror.ErrInvalidArgument, Message: msg}
}

func (b *businessLogic) GetAirOffers(ctx context.Context, orgID, rfqID int32) (*AirOffersResponse, error) {
	r, err := b.dl.GetRFQByID(ctx, orgID, rfqID)
	if err != nil || r == nil {
		return nil, svcerror.NewServiceError(svcerror.ErrResourceNotFound)
	}
	if air.NormalizeMode(r.TransportMode) != air.ModeAir {
		return nil, airOfferError("airline offers are only for air RFQs")
	}
	if r.Origin == nil || r.Destination == nil {
		return nil, airOfferError("add the origin and destination airports to get airline offers")
	}
	ready := time.Now().UTC().Add(48 * time.Hour)
	if r.TargetDate != nil && r.TargetDate.After(ready) {
		ready = *r.TargetDate
	}
	kg := chargeableKg(r)
	cards, err := b.dl.ValidAirRateCards(ctx, orgID, *r.Origin, *r.Destination, ready)
	if err != nil {
		return nil, err
	}
	resp := &AirOffersResponse{ChargeableKg: kg, Offers: air.RateCardOffers(cards, kg)}
	provider, perr := air.ResolveOfferProvider()
	if perr == nil {
		live, err := provider.Offers(ctx, air.OfferRequest{Origin: *r.Origin, Destination: *r.Destination, ReadyDate: ready, ChargeableKg: kg})
		if err != nil {
			// shortcut: provider errors are shown as written; wrap a live marketplace's network errors before showing them.
			return nil, airOfferError(err.Error())
		}
		for i := range live {
			live[i].Source = "MARKETPLACE"
		}
		resp.Offers = append(resp.Offers, live...)
		resp.Provider, resp.Simulated = provider.Name(), provider.Name() == "AIR_OFFERS_SIMULATED"
	} else if len(resp.Offers) == 0 {
		return nil, airOfferError("no air rate card for " + *r.Origin + " → " + *r.Destination + " is valid on " + ready.Format("2 Jan 2006") +
			", and live airline offers are not connected yet. Add a rate card under Rate Management, or enter the airline's price as a manual quote.")
	}
	sort.SliceStable(resp.Offers, func(i, j int) bool { return resp.Offers[i].Total < resp.Offers[j].Total })
	return resp, nil
}

func makeGetAirOffersEndpoint(bl BusinessLogic) endpoint.Endpoint {
	return func(ctx context.Context, request interface{}) (interface{}, error) {
		req := request.(*spec.GetCarrierRatesRequest)
		orgID, err := getOrgID(ctx)
		if err != nil {
			return nil, err
		}
		resp, err := bl.GetAirOffers(ctx, orgID, req.ID)
		if err != nil {
			return nil, err
		}
		return &spec.GetCarrierRatesResponse{Data: resp}, nil
	}
}
