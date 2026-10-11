import { PhoneCarousel, type ImageItem } from './PhoneCarousel'

const SHOWCASE_IMAGES: ImageItem[] = [
  { src: '/slide1.png', alt: 'PayPage storefront example 1' },
  { src: '/slide2.png', alt: 'PayPage storefront example 2' },
  { src: '/slide3.png', alt: 'PayPage storefront example 3' },
  { src: '/slide4.png', alt: 'PayPage storefront example 4' },
  { src: '/slide5.png', alt: 'PayPage storefront example 5' },
  { src: '/slide6.png', alt: 'PayPage storefront example 6' },
]

/** Three-phone showcase that shuffles through the storefront example slides. */
export default function PhoneMockupBasic() {
  return <PhoneCarousel images={SHOWCASE_IMAGES} />
}
