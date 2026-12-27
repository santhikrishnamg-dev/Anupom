import { ThemeOption, ThemePalette } from '../types';

export const THEME_OPTIONS: ThemeOption[] = [
  // =========================================================================
  // LIQUID GLASS DESIGN SYSTEM THEMES
  // =========================================================================
  {
    id: 'aurora-glass',
    name: 'Aurora Glass',
    nameArabic: 'زجاج أورورا التكيفي',
    description: 'Deep indigo-obsidian aurora glass with adaptive Light, Dark & Auto OS mode.',
    mode: 'dark',
    colors: {
      bg: '#0B0A1F',
      card: '#1C1A40',
      primary: '#A5B4FC',
      accent: '#5EEAD4',
      border: '#34306B'
    }
  },
  {
    id: 'ocean-breeze',
    name: 'Ocean Breeze',
    nameArabic: 'نسيم المحيط السائل',
    description: 'Deep oceanic marine glass canvas with luminous aquamarine & ice sapphire frosted surfaces.',
    mode: 'dark',
    colors: {
      bg: '#061325',
      card: '#0a1d37',
      primary: '#06b6d4',
      accent: '#2dd4bf',
      border: '#1e3a5f'
    }
  },
  {
    id: 'sunset-glow',
    name: 'Sunset Glow',
    nameArabic: 'وهج الغروب المخملي',
    description: 'Warm twilight plum canvas with rich sunset amber, coral and rose specular highlights.',
    mode: 'dark',
    colors: {
      bg: '#130a16',
      card: '#211026',
      primary: '#f97316',
      accent: '#fb7185',
      border: '#4a2255'
    }
  },
  {
    id: 'midnight-glass',
    name: 'Midnight Glass',
    nameArabic: 'زجاج منتصف الليل الفاخر',
    description: 'Deep smoke carbon canvas with subtle champagne gold trim and crystal-clear borders.',
    mode: 'dark',
    isBase: true,
    colors: {
      bg: '#090d16',
      card: '#111827',
      primary: '#f59e0b',
      accent: '#10b981',
      border: '#1e293b'
    }
  },
  {
    id: 'forest-mist',
    name: 'Forest Mist',
    nameArabic: 'ضباب الغابة الزمردي',
    description: 'Deep botanical jade mist canvas with sovereign emerald and soft mint frosted surfaces.',
    mode: 'dark',
    colors: {
      bg: '#04140f',
      card: '#08251c',
      primary: '#10b981',
      accent: '#34d399',
      border: '#134031'
    }
  },
  {
    id: 'aurora-light',
    name: 'Aurora Light',
    nameArabic: 'أورورا الصباحي الناصع',
    description: 'High-contrast frosted arctic daylight porcelain with royal sapphire and crisp micro-borders.',
    mode: 'light',
    colors: {
      bg: '#f4f7fb',
      card: '#ffffff',
      primary: '#2563eb',
      accent: '#4f46e5',
      border: '#cbd5e1'
    }
  },
  {
    id: 'crystal-wave',
    name: 'Crystal Wave',
    nameArabic: 'موجة الكريستال الساحلية',
    description: 'Luminous coastal pearl canvas with shimmering crystal teal and ocean glass depth.',
    mode: 'light',
    colors: {
      bg: '#f8fafc',
      card: '#ffffff',
      primary: '#0d9488',
      accent: '#0284c7',
      border: '#cbd5e1'
    }
  },
  {
    id: 'executive-light',
    name: 'Executive Light',
    nameArabic: 'الوضع التنفيذي الفاتح',
    description: 'Crisp alabaster canvas (#F5F7F9) with pure white cards, deep pine-teal accents, and emerald highlights.',
    mode: 'light',
    colors: {
      bg: '#F5F7F9',
      card: '#FFFFFF',
      primary: '#163834',
      accent: '#2B935B',
      border: '#E4E9F0'
    }
  },

  // =========================================================================
  // CLASSIC CORPORATE PALETTES (Maintained for full backward compatibility)
  // =========================================================================
  {
    id: 'obsidian-gold',
    name: 'Executive Obsidian & Gold',
    nameArabic: 'أوبسيديان وذهب تنفيذي',
    description: 'The authoritative base theme: deep carbon obsidian canvas with rich warm amber-gold and emerald highlights.',
    mode: 'dark',
    colors: {
      bg: '#0b0f19',
      card: '#0f172a',
      primary: '#f59e0b',
      accent: '#10b981',
      border: '#1e293b'
    }
  },
  {
    id: 'sapphire-navy',
    name: 'Corporate Navy & Sapphire',
    nameArabic: 'كحلي ياقوتي مؤسسي',
    description: 'Deep royal oceanic canvas with vivid electric sapphire and cyan accents. High-trust enterprise ERP aesthetic.',
    mode: 'dark',
    colors: {
      bg: '#060d19',
      card: '#0b162c',
      primary: '#38bdf8',
      accent: '#3b82f6',
      border: '#1e293b'
    }
  },
  {
    id: 'qatar-maroon',
    name: 'Qatar Maroon & Titanium',
    nameArabic: 'عنابي قطري وتيتانيوم',
    description: 'Prestige Qatar national maroon & garnet with warm bronze trim, honoring Anupom Trading & Contracting Company corporate identity.',
    mode: 'dark',
    colors: {
      bg: '#10080d',
      card: '#1a0d16',
      primary: '#e11d48',
      accent: '#fb7185',
      border: '#371827'
    }
  },
  {
    id: 'emerald-pine',
    name: 'Sovereign Emerald & Jade',
    nameArabic: 'زمردي سيادي وأخضر يشم',
    description: 'Rich dark pine forest canvas with lustrous emerald, jade, and champagne gold trim. Sovereign wealth & ESG style.',
    mode: 'dark',
    colors: {
      bg: '#04120e',
      card: '#09211b',
      primary: '#10b981',
      accent: '#34d399',
      border: '#133a2f'
    }
  },
  {
    id: 'amethyst-slate',
    name: 'Royal Amethyst & Violet',
    nameArabic: 'جمشت ملكي وبنفسجي',
    description: 'Deep twilight violet canvas with crisp amethyst and indigo neon highlights. Modern high-tech executive feel.',
    mode: 'dark',
    colors: {
      bg: '#0a0815',
      card: '#130e26',
      primary: '#a855f7',
      accent: '#c084fc',
      border: '#2a1e4d'
    }
  },
  {
    id: 'nordic-light',
    name: 'Nordic Executive Light',
    nameArabic: 'أبيض مكتبي ناصع',
    description: 'Ultra-clean high-contrast daylight mode with porcelain canvas, slate-900 typography, and crisp sapphire borders.',
    mode: 'light',
    colors: {
      bg: '#f8fafc',
      card: '#ffffff',
      primary: '#0284c7',
      accent: '#0f172a',
      border: '#cbd5e1'
    }
  },
  {
    id: 'sand-gold-light',
    name: 'Desert Sand & Amber Light',
    nameArabic: 'رمال صحراوية وعنبر دافئ',
    description: 'Warm Gulf desert sand canvas with rich amber-honey trims and terracotta accents for comfortable daytime auditing.',
    mode: 'light',
    colors: {
      bg: '#fbf9f4',
      card: '#ffffff',
      primary: '#d97706',
      accent: '#9a3412',
      border: '#e7decb'
    }
  }
];

export function getThemeOption(palette: ThemePalette): ThemeOption {
  return THEME_OPTIONS.find(t => t.id === palette) || THEME_OPTIONS[0];
}
