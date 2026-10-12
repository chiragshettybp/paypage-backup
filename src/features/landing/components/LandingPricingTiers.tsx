const plans = [
  {
    id: 'pricing-autodm',
    name: 'FREE',
    price: 'AutoDm',
    popular: false,
  },
  {
    id: 'pricing-clipping',
    name: 'Earn Money',
    price: 'by Clipping',
    popular: true,
  },
  {
    id: 'pricing-forever',
    name: 'FREE',
    price: 'Forever',
    popular: false,
  },
]

export default function PricingPlans() {
  return (
    <section className="pricing-section" data-purpose="feature-highlights">
      <div className="pricing-container">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className={`pricing-card ${plan.popular ? 'pricing-card-popular' : ''}`}
          >
            {plan.popular && <div className="popular-badge">MOST POPULAR</div>}

            <h3 className="plan-name">{plan.name}</h3>

            <p className="plan-price">
              <span className="price-amount">{plan.price}</span>
            </p>
          </div>
        ))}
      </div>

      <style>{`
        * {
          box-sizing: border-box;
        }

        .pricing-section {
          width: 100%;
          padding: var(--landing-pricing-pt, 34px) 16px var(--landing-pricing-pb, 22px);
          background: #fafbf9;
          font-family: Inter, ui-sans-serif, system-ui, -apple-system,
            "Segoe UI", Roboto, Arial, Helvetica, sans-serif;
          -webkit-font-smoothing: antialiased;
        }

        .pricing-container {
          width: 100%;
          max-width: 608px;
          margin: 0 auto;
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 12px;
          align-items: stretch;
        }

        .pricing-card {
          position: relative;
          min-width: 0;
          height: var(--landing-card-h, 96px);
          border-radius: 16px;
          background: #d6d5d1;
          border: 1px solid #c7c6c2;
          box-shadow: 0 1px 2px rgba(16, 16, 20, 0.04);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          padding: var(--landing-card-pt, 16px) 10px var(--landing-card-pb, 12px);
          color: #111111;
          text-align: center;
        }

        .pricing-card-popular {
          background: #f5d319;
          border-color: #e6c000;
          box-shadow: 0 2px 10px -3px rgba(180, 160, 0, 0.35);
        }

        .popular-badge {
          position: absolute;
          top: -11px;
          left: 50%;
          transform: translateX(-50%);
          z-index: 1;
          white-space: nowrap;
          background: #ffffff;
          border: 1.5px solid #d5b51c;
          border-radius: 999px;
          padding: 4px 9px;
          font-size: 10px;
          line-height: 1;
          font-weight: 700;
          letter-spacing: 0.02em;
          color: #111111;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.1);
        }

        .plan-name {
          margin: 0 0 2px;
          font-size: 13px;
          line-height: 1.35;
          font-weight: 600;
          letter-spacing: -0.1px;
          color: #111111;
          opacity: 0.62;
          white-space: nowrap;
        }

        .plan-price {
          display: flex;
          align-items: baseline;
          justify-content: center;
          margin: 0;
          white-space: nowrap;
        }

        .price-amount {
          font-size: 18px;
          line-height: 1.3;
          font-weight: 800;
          letter-spacing: -0.3px;
          color: #111111;
        }

        @media (max-width: 520px) {
          .pricing-section {
            padding: var(--landing-pricing-pt, 28px) 10px var(--landing-pricing-pb, 18px);
          }

          .pricing-container {
            gap: 8px;
          }

          .pricing-card {
            height: var(--landing-card-h, 86px);
            border-radius: 14px;
            padding: var(--landing-card-pt, 15px) 4px var(--landing-card-pb, 10px);
          }

          .plan-name {
            font-size: clamp(12px, 3.5vw, 13px);
            line-height: 1.35;
            letter-spacing: -0.1px;
            margin-bottom: 2px;
          }

          .price-amount {
            font-size: clamp(15px, 4.2vw, 18px);
            letter-spacing: -0.3px;
          }

          .popular-badge {
            top: -10px;
            font-size: clamp(8.5px, 2.6vw, 10px);
            padding: 3px 7px;
            border-width: 1.5px;
          }
        }
      `}</style>
    </section>
  )
}
