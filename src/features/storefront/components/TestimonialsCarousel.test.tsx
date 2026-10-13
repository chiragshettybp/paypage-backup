import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TestimonialsCarousel } from './TestimonialsCarousel'
import type { StorefrontTestimonial } from '../../../lib/types'

function item(id: string, content = 'Great work'): StorefrontTestimonial {
  return {
    id,
    creator_id: 'creator-1',
    customer_name: 'Ada',
    customer_designation: null,
    content,
    rating: 5,
    is_pinned: false,
    position: 0,
    created_at: '2026-04-15T00:00:00.000Z',
  }
}

const items = [item('a'), item('b'), item('c')]

describe('TestimonialsCarousel controls', () => {
  afterEach(() => cleanup())

  it('shows arrows and the show-all button by default', () => {
    render(<TestimonialsCarousel items={items} />)
    expect(screen.getByLabelText('Previous testimonial')).toBeInTheDocument()
    expect(screen.getByLabelText('Next testimonial')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /show all 3/i })).toBeInTheDocument()
  })

  it('hides the arrows when showArrows is false', () => {
    render(<TestimonialsCarousel items={items} showArrows={false} />)
    expect(screen.queryByLabelText('Previous testimonial')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Next testimonial')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /show all 3/i })).toBeInTheDocument()
  })

  it('hides the show-all button when showAll is false', () => {
    render(<TestimonialsCarousel items={items} showAll={false} />)
    expect(screen.queryByRole('button', { name: /show all/i })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Previous testimonial')).toBeInTheDocument()
  })

  it('renders no controls at all when both are disabled', () => {
    render(<TestimonialsCarousel items={items} showArrows={false} showAll={false} />)
    expect(screen.queryByLabelText('Previous testimonial')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /show all/i })).not.toBeInTheDocument()
    expect(screen.getAllByText('Great work')).toHaveLength(items.length)
  })
})

describe('TestimonialCard layout', () => {
  afterEach(() => cleanup())

  it('shows the author name in the header and never the old date chip', () => {
    render(<TestimonialsCarousel items={[item('a')]} showArrows={false} showAll={false} />)
    expect(screen.getByText('Ada')).toBeInTheDocument()
    expect(screen.queryByText('15th Apr')).not.toBeInTheDocument()
  })

  it('shows a Pinned badge for pinned testimonials', () => {
    render(
      <TestimonialsCarousel items={[{ ...item('a'), is_pinned: true }]} showArrows={false} showAll={false} />,
    )
    expect(screen.getByText('Pinned')).toBeInTheDocument()
    expect(screen.getByText('Ada')).toBeInTheDocument()
  })

  it('renders no footer (and no divider) when there is no designation and the text is short', () => {
    const { container } = render(
      <TestimonialsCarousel items={[item('a')]} showArrows={false} showAll={false} />,
    )
    expect(container.querySelector('article .border-t')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /read more/i })).not.toBeInTheDocument()
  })

  it('renders a Read more control and a divider only for long testimonials', () => {
    render(
      <TestimonialsCarousel
        items={[item('a', 'x'.repeat(160))]}
        showArrows={false}
        showAll={false}
      />,
    )
    expect(screen.getByRole('button', { name: /read more/i })).toBeInTheDocument()
  })
})
