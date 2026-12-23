import { useState } from 'react';
import CalculatorLayout from '../shared/CalculatorLayout';
import { CalcInputs, NumberField, SelectField, Checkbox, Results, Stat, Breakdown, PanelTitle } from '../shared/CalcUI';
import { indiaImportDuty, DEFAULT_FREIGHT_PCT, DEFAULT_INSURANCE_PCT, num, fmt, fmtMoney } from '../shared/calc';
import { Landmark, Percent, Receipt, Wheat, FileQuestion, RefreshCcw } from 'lucide-react';
import { ConceptGrid, FormulaFlow, StepFlow } from '../../references/shared/Explainers';

const PATH = '/tools/duty-calculator';
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CNY', 'JPY', 'AED', 'SGD', 'INR'];

export default function DutyCalculatorPage() {
  const [currency, setCurrency] = useState('USD');
  const [fx, setFx] = useState('');
  const [fob, setFob] = useState('');
  const [freight, setFreight] = useState('');
  const [insurance, setInsurance] = useState('');
  const [freightUnknown, setFreightUnknown] = useState(false);
  const [insuranceUnknown, setInsuranceUnknown] = useState(false);
  const [bcd, setBcd] = useState('');
  const [aidc, setAidc] = useState('');
  const [sws, setSws] = useState('10');
  const [igst, setIgst] = useState('18');
  const [cess, setCess] = useState('');

  const isInr = currency === 'INR';
  const exchangeRate = isInr ? 1 : num(fx);
  const r = indiaImportDuty({
    fob, freight, insurance, exchangeRate, freightUnknown, insuranceUnknown,
    bcdPct: bcd, aidcPct: aidc, swsPct: sws, igstPct: igst, cessPct: cess,
  });
  const inr = (v) => fmtMoney(v, 'INR');
  const missing = !num(fob) ? 'Enter the invoice (FOB) value.' : !exchangeRate ? `Enter the customs exchange rate for ${currency}.` : null;

  return (
    <CalculatorLayout
      path={PATH}
      subtitle="Estimate Indian import duty and IGST on a shipment from its value and the duty rates for its HSN code."
      note={<>This is an estimate. Duty rates change with each Budget and through exemption notifications, and some goods carry anti-dumping or safeguard duty that isn't included here. Check the current rates for your HSN code in the Customs Tariff on the CBIC website or ICEGATE, and confirm with your customs broker before you import.</>}
      explainerTitle="How Indian import duty is built"
      explainerSubtitle="Duty is calculated in layers. Each layer is a percentage of the value before it."
      explainer={
        <>
          <FormulaFlow
            title="Worked example: assessable value ₹1,00,000, BCD 10%, IGST 18%"
            terms={[
              { value: '₹10,000', label: 'BCD', sub: '10% of AV', tone: 'teal' },
              { value: '₹1,000', label: 'SWS', sub: '10% of BCD', tone: 'blue' },
              { value: '₹19,980', label: 'IGST', sub: '18% of ₹1,11,000', tone: 'violet' },
            ]}
            ops={['+', '+']}
            result={{ value: '₹30,980', label: 'Total duty', sub: '31% of the AV' }}
            caption="IGST is charged on the assessable value plus BCD, AIDC and SWS, so it is a tax on the duties too."
          />
          <StepFlow steps={[
            { icon: Landmark, title: 'Assessable value', text: 'The CIF value (cost + insurance + freight) converted to rupees at the customs exchange rate.' },
            { icon: Percent, title: 'BCD, AIDC and SWS', text: 'Basic Customs Duty on AV by HSN code, AIDC on some goods, and a Social Welfare Surcharge of usually 10% of BCD.' },
            { icon: Receipt, title: 'IGST and cess', text: 'IGST at the goods’ GST rate on AV + BCD + AIDC + SWS. A compensation cess applies to a few goods on the same base.' },
          ]} />
          <ConceptGrid columns={3} items={[
            { icon: FileQuestion, title: 'Freight not known?', text: <>Customs adds {DEFAULT_FREIGHT_PCT}% of FOB for freight and {DEFAULT_INSURANCE_PCT}% of FOB for insurance.</> },
            { icon: Wheat, title: 'AIDC', text: 'The Agriculture Infrastructure and Development Cess applies only to listed goods, often with BCD cut to match.' },
            { icon: RefreshCcw, title: 'IGST credit', text: 'GST-registered importers can usually claim the IGST paid on import as input tax credit. BCD and SWS are a real cost.' },
          ]} />
        </>
      }
      faqs={[
        { q: 'Where do I find the duty rates for my product?', a: 'Look up your HSN code in the Indian Customs Tariff on the CBIC website, or use the duty lookup on ICEGATE. Check for exemption notifications and any trade agreement rate if you have a certificate of origin.' },
        { q: 'Can I claim back the IGST?', a: 'GST-registered businesses can usually claim IGST paid on imports as input tax credit. BCD, AIDC and SWS are a cost and cannot be claimed back.' },
        { q: 'Which exchange rate applies?', a: 'The customs exchange rate notified by CBIC, which is published regularly and applies on the date the Bill of Entry is filed. It differs from the bank rate.' },
        { q: 'Does a free trade agreement reduce duty?', a: 'Often, yes. With a valid certificate of origin under an agreement such as those with ASEAN, the UAE or Japan, BCD can be reduced or removed. Enter the preferential BCD rate here.' },
      ]}
      cta={{ title: 'Let us handle clearance.', text: 'LogisticsHQ customs brokerage checks HSN classification and documents before your cargo lands.', primary: { label: 'Customs brokerage', to: '/services/customs' } }}
    >
      <CalcInputs>
        <PanelTitle>Shipment value</PanelTitle>
        <div className="calc-grid">
          <SelectField label="Invoice currency" value={currency} onChange={setCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} />
          {!isInr && <NumberField label={`Customs exchange rate (1 ${currency})`} value={fx} onChange={setFx} suffix="₹" hint="As notified by CBIC" />}
          <NumberField label="Invoice value (FOB)" value={fob} onChange={setFob} suffix={currency} />
        </div>
        <div className="calc-grid">
          <div className="calc-field">
            <NumberField label="Freight" value={freightUnknown ? '' : freight} onChange={setFreight} suffix={currency} placeholder={freightUnknown ? `${DEFAULT_FREIGHT_PCT}% of FOB` : ''} />
            <Checkbox label="I don't know the freight" checked={freightUnknown} onChange={setFreightUnknown} />
          </div>
          <div className="calc-field">
            <NumberField label="Insurance" value={insuranceUnknown ? '' : insurance} onChange={setInsurance} suffix={currency} placeholder={insuranceUnknown ? `${DEFAULT_INSURANCE_PCT}% of FOB` : ''} />
            <Checkbox label="I don't know the insurance" checked={insuranceUnknown} onChange={setInsuranceUnknown} />
          </div>
        </div>

        <PanelTitle>Duty rates for your HSN code</PanelTitle>
        <div className="calc-grid">
          <NumberField label="Basic Customs Duty" value={bcd} onChange={setBcd} suffix="%" />
          <NumberField label="AIDC" value={aidc} onChange={setAidc} suffix="%" hint="Only if it applies" />
          <NumberField label="Social Welfare Surcharge" value={sws} onChange={setSws} suffix="% of BCD" hint="Usually 10%; 0 if exempt" />
          <NumberField label="IGST" value={igst} onChange={setIgst} suffix="%" hint="Common rates: 5%, 18%, 40%" />
          <NumberField label="Compensation cess" value={cess} onChange={setCess} suffix="%" hint="Only if it applies" />
        </div>
      </CalcInputs>

      <Results isEmpty={Boolean(missing)} empty={missing}>
        <div className="calc-stats">
          <Stat highlight label="Total duty and taxes" value={inr(r.total)} detail={`${fmt(r.effectivePct, 2)}% of assessable value`} />
          <Stat label="Customs duty" value={inr(r.customsDuty)} detail="BCD + AIDC + SWS (a cost)" />
          <Stat label="IGST" value={inr(r.igst)} detail="Usually claimable as credit" />
          <Stat label="Landed value" value={inr(r.landedCost)} detail="Assessable value + duty" />
        </div>
        <Breakdown
          rows={[
            [`Assessable value (CIF${isInr ? '' : ` × ₹${fmt(exchangeRate, 4)}`})`, inr(r.assessable)],
            ...(freightUnknown ? [[`Freight included at ${DEFAULT_FREIGHT_PCT}% of FOB`, inr(r.freight)]] : []),
            ...(insuranceUnknown ? [[`Insurance included at ${DEFAULT_INSURANCE_PCT}% of FOB`, inr(r.insurance)]] : []),
            [`Basic Customs Duty (${fmt(num(bcd))}%)`, inr(r.bcd)],
            ...(r.aidc ? [[`AIDC (${fmt(num(aidc))}%)`, inr(r.aidc)]] : []),
            [`Social Welfare Surcharge (${fmt(num(sws))}% of BCD)`, inr(r.sws)],
            [`IGST (${fmt(num(igst))}% on ${inr(r.igstBase)})`, inr(r.igst)],
            ...(r.cess ? [[`Compensation cess (${fmt(num(cess))}%)`, inr(r.cess)]] : []),
          ]}
          total={['Total duty and taxes', inr(r.total)]}
        />
      </Results>
    </CalculatorLayout>
  );
}
