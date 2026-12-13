import {
  IconHomeDollar, IconCashBanknote, IconBuildingBank, IconDroplet, IconRipple,
  IconReceiptTax, IconShieldCheck, IconFlood, IconTools, IconHammer,
  IconSparkles, IconCertificate, IconBug, IconLock, IconReceipt, IconPigMoney,
  IconBuildingCommunity, IconUserCog, IconBolt,
} from '@tabler/icons-react'

// One color and icon per category, used in lists, filters and pickers.
type CategoryIconConfig = {
  bg: string
  color: string
  Icon: React.ComponentType<{ size?: number; className?: string; stroke?: number }>
}

export const CATEGORY_ICONS: Record<string, CategoryIconConfig> = {
  rental_income:       { bg: '#2A2210', color: '#E8A830', Icon: IconHomeDollar },
  escrow_refund:       { bg: '#0F2A1A', color: '#4CAF7D', Icon: IconCashBanknote },
  mortgage_pi:         { bg: '#141B28', color: '#8B9BB4', Icon: IconBuildingBank },
  extra_principal:     { bg: '#141B28', color: '#A9B8D0', Icon: IconPigMoney },
  water:               { bg: '#0A1E22', color: '#4DB6C8', Icon: IconDroplet },
  sewer:               { bg: '#141820', color: '#7D8CA8', Icon: IconRipple },
  property_tax:        { bg: '#2A100E', color: '#E05C4B', Icon: IconReceiptTax },
  home_insurance:      { bg: '#1A1228', color: '#9B7FD4', Icon: IconShieldCheck },
  flood_insurance:     { bg: '#0A1428', color: '#5B8DD4', Icon: IconFlood },
  repairs:             { bg: '#221408', color: '#D4854B', Icon: IconTools },
  capital_improvement: { bg: '#221A04', color: '#C4A034', Icon: IconHammer },
  cleaning:            { bg: '#0A2018', color: '#4DB494', Icon: IconSparkles },
  home_warranty:       { bg: '#141228', color: '#7B74D4', Icon: IconCertificate },
  pest_control:        { bg: '#1E1408', color: '#A47840', Icon: IconBug },
  pmi:                 { bg: '#1C1B19', color: '#9A9488', Icon: IconLock },
  hoa:                 { bg: '#10201E', color: '#5FB8A8', Icon: IconBuildingCommunity },
  property_management: { bg: '#1E1424', color: '#B07FC4', Icon: IconUserCog },
  utilities:           { bg: '#22200A', color: '#D4C24B', Icon: IconBolt },
  other:               { bg: '#1E1A14', color: '#8B8070', Icon: IconReceipt },
}

export function CategoryIcon({ category, size = 36 }: { category: string; size?: number }) {
  const cfg = CATEGORY_ICONS[category] ?? CATEGORY_ICONS.other
  const { Icon } = cfg
  const iconSize = size <= 24 ? 13 : size <= 32 ? 15 : 17
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center ring-1 ring-inset ring-white/[0.04]"
      style={{ width: size, height: size, background: cfg.bg, color: cfg.color, borderRadius: size <= 24 ? 6 : 10 }}
    >
      <Icon size={iconSize} stroke={1.75} />
    </span>
  )
}
