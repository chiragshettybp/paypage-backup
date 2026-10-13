import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PayWhatYouLikeField } from './PayWhatYouLikeField'
import { PricingFields, type PricingFieldValues } from './PricingFields'
import { PricingLabel } from './PricingLabel'
import { EMPTY_PRICING_CONFIG, type PricingConfig } from '../../lib/pricing'

const pwywl: PricingConfig = {
  type: 'customer_decides',
  fixedPrice: 0,
  minimumPrice: 100,
  suggestedPrice: 300,
  compareAtPrice: null,
}

describe('PricingLabel', () => {
  it('renders one shared string per pricing mode', () => {
    const { rerender } = render(<PricingLabel fields={{ price: 199, pricing_type: 'fixed' }} />)
    expect(screen.getByText('₹199')).toBeDefined()

    rerender(<PricingLabel fields={{ price: 0, pricing_type: 'fixed' }} />)
    expect(screen.getByText('Free')).toBeDefined()

    rerender(<PricingLabel fields={{ pricing_type: 'customer_decides', minimum_price: 199 }} />)
    expect(screen.getByText('From ₹199')).toBeDefined()

    rerender(<PricingLabel fields={{ pricing_type: 'customer_decides', minimum_price: 0 }} />)
    expect(screen.getByText('Pay what you like')).toBeDefined()
  })

  it('falls back to fixed for a legacy row with no pricing_type', () => {
    render(<PricingLabel fields={{ price: 499 }} />)
    expect(screen.getByText('₹499')).toBeDefined()
  })

  it('only shows the suggestion when asked', () => {
    const fields = { pricing_type: 'customer_decides', minimum_price: 100, suggested_price: 300 }
    const { rerender } = render(<PricingLabel fields={fields} />)
    expect(screen.queryByText(/Suggested/)).toBeNull()

    rerender(<PricingLabel fields={fields} showSuggestion />)
    expect(screen.getByText('Suggested ₹300')).toBeDefined()
  })
})

describe('PricingFields', () => {
  const base: PricingFieldValues = {
    pricing_type: 'fixed',
    fixed_price: '299',
    minimum_price: '',
    suggested_price: '',
  }

it('switches fields when the pricing mode changes', () => {
    const onChange = vi.fn()
    render(<PricingFields values={base} onChange={onChange} errors={{}} />)

    expect(screen.getByLabelText(/^Price \(₹\)/)).toBeDefined()
    expect(screen.queryByLabelText(/Minimum price/)).toBeNull()

    fireEvent.click(screen.getByLabelText(/^Buyers decide price/))
    expect(onChange).toHaveBeenCalledWith({ pricing_type: 'customer_decides' })
  })

  it('does not re-emit when the active mode is re-selected', () => {
    const onChange = vi.fn()
    render(<PricingFields values={base} onChange={onChange} errors={{}} />)
    fireEvent.click(screen.getByLabelText(/^Fixed price/))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('explains the free path when a fixed price is zero', () => {
    render(<PricingFields values={{ ...base, fixed_price: '0' }} onChange={vi.fn()} errors={{}} />)
    expect(screen.getByText(/Free — buyers get instant access/)).toBeDefined()
  })

  it('shows minimum and suggested fields for customer_decides', () => {
    render(
      <PricingFields
        values={{ ...base, pricing_type: 'customer_decides', minimum_price: '100', suggested_price: '300' }}
        onChange={vi.fn()}
        errors={{}}
      />,
    )
    expect(screen.getByLabelText(/Minimum price/)).toBeDefined()
    expect(screen.getByLabelText(/Suggested price/)).toBeDefined()
    expect(screen.queryByLabelText(/^Price \(₹\)$/)).toBeNull()
  })

  it('surfaces field errors', () => {
    render(<PricingFields values={base} onChange={vi.fn()} errors={{ fixed_price: 'Price cannot be negative.' }} />)
    expect(screen.getByRole('alert').textContent).toBe('Price cannot be negative.')
  })
})

describe('PayWhatYouLikeField', () => {
  it('offers generated presets and flags the creator suggestion as recommended', () => {
    render(<PayWhatYouLikeField config={pwywl} value="" onChange={vi.fn()} />)

    expect(screen.getByLabelText(/^₹100/)).toBeDefined()
    expect(screen.getByText('Recommended')).toBeDefined()
    expect(screen.getByText('Custom amount')).toBeDefined()
  })

  it('emits the preset amount when one is chosen', () => {
    const onChange = vi.fn()
    render(<PayWhatYouLikeField config={pwywl} value="" onChange={onChange} />)
    fireEvent.click(screen.getByLabelText(/^₹300/))
    expect(onChange).toHaveBeenCalledWith('300')
  })

  it('reveals a money input for an amount that is not a preset', () => {
    render(<PayWhatYouLikeField config={pwywl} value="175" onChange={vi.fn()} />)
    expect(screen.getByLabelText('Amount (₹)')).toBeDefined()
    expect(screen.getByText('Must be at least ₹100.')).toBeDefined()
  })

  it('allows ₹0 when the creator set no minimum', () => {
    render(
      <PayWhatYouLikeField config={{ ...EMPTY_PRICING_CONFIG, type: 'customer_decides' }} value="0" onChange={vi.fn()} />,
    )
    expect(screen.getByText('Any amount, including ₹0.')).toBeDefined()
  })

  it('reports an error through the radiogroup description', () => {
    render(<PayWhatYouLikeField config={pwywl} value="" onChange={vi.fn()} error="Choose an amount." />)
    expect(screen.getByRole('alert').textContent).toBe('Choose an amount.')
    expect(screen.getByRole('radiogroup').getAttribute('aria-describedby')).toBeTruthy()
  })
})
