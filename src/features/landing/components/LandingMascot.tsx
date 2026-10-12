const MASCOT_IMAGE =
  'https://lh3.googleusercontent.com/aida-public/AB6AXuBC0LmwnfQhzBZGUDkRf2uag9ykc51TFtw1dWfdQTaoCK0fDrAouJHUi9ArnTM9wYJ6q4X333aOaCgGwrQDmghsoEyi4wJ1p4_KFD7H2gYZ3dVov2dSiKqQ66wuzBkkRnpWtNLE5xSPtPBHQ_PcdKiQpU31YXrN3sGREjcwxAUwqRywpVav36ZmlTqRuSo9Bn9IjhLvWBlktCHyt2V82ujWUcPCkPXm53ykny1096F2xhKah2sNjqeN7Z0px7od8T74Ow'

export function LandingMascot() {
  return (
    <div className="flex justify-center" data-purpose="mascot">
      <img
        src={MASCOT_IMAGE}
        alt=""
        aria-hidden="true"
        className="h-[var(--landing-mascot-h)] w-auto object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.14)]"
        width={120}
        height={120}
        loading="eager"
        fetchPriority="high"
        decoding="async"
      />
    </div>
  )
}
