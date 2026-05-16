export type CountryCentroid = {
  countryNamePt: string
  countryNameEn: string
  aliases: string[]
  latitude: number
  longitude: number
}

type CountryLanguage = 'pt' | 'en'

const normalizeCountryName = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

export const countryCentroids: CountryCentroid[] = [
  {
    countryNamePt: 'Brasil',
    countryNameEn: 'Brazil',
    aliases: ['Brazil'],
    latitude: -10,
    longitude: -55,
  },
  {
    countryNamePt: 'México',
    countryNameEn: 'Mexico',
    aliases: ['Mexico'],
    latitude: 23,
    longitude: -102,
  },
  {
    countryNamePt: 'Omã',
    countryNameEn: 'Oman',
    aliases: ['Oman', 'Oma'],
    latitude: 23.2,
    longitude: 57.4,
  },
  {
    countryNamePt: 'Colômbia',
    countryNameEn: 'Colombia',
    aliases: ['Colombia'],
    latitude: 4.5,
    longitude: -74,
  },
  {
    countryNamePt: 'Camarões',
    countryNameEn: 'Cameroon',
    aliases: ['Cameroon', 'Camaroes'],
    latitude: 5,
    longitude: 12,
  },
  {
    countryNamePt: 'Nigéria',
    countryNameEn: 'Nigeria',
    aliases: ['Nigeria'],
    latitude: 9,
    longitude: 8,
  },
  {
    countryNamePt: 'Tanzânia',
    countryNameEn: 'Tanzania',
    aliases: ['Tanzania'],
    latitude: -6.3,
    longitude: 34.8,
  },
  {
    countryNamePt: 'África do Sul',
    countryNameEn: 'South Africa',
    aliases: ['Africa do Sul'],
    latitude: -29,
    longitude: 24,
  },
  {
    countryNamePt: 'Polinésia Francesa',
    countryNameEn: 'French Polynesia',
    aliases: ['Polinesia Francesa'],
    latitude: -17.6,
    longitude: -149.5,
  },
  {
    countryNamePt: 'Estados Unidos',
    countryNameEn: 'United States',
    aliases: ['USA', 'United States of America', 'EUA'],
    latitude: 39,
    longitude: -98,
  },
  {
    countryNamePt: 'Costa Rica',
    countryNameEn: 'Costa Rica',
    aliases: [],
    latitude: 10,
    longitude: -84,
  },
  {
    countryNamePt: 'Panamá',
    countryNameEn: 'Panama',
    aliases: ['Panama'],
    latitude: 8.5,
    longitude: -80,
  },
  {
    countryNamePt: 'Peru',
    countryNameEn: 'Peru',
    aliases: [],
    latitude: -10,
    longitude: -76,
  },
  {
    countryNamePt: 'Equador',
    countryNameEn: 'Ecuador',
    aliases: [],
    latitude: -1.5,
    longitude: -78,
  },
  {
    countryNamePt: 'Índia',
    countryNameEn: 'India',
    aliases: ['India'],
    latitude: 21,
    longitude: 78,
  },
  {
    countryNamePt: 'China',
    countryNameEn: 'China',
    aliases: [],
    latitude: 35,
    longitude: 103,
  },
  {
    countryNamePt: 'Japão',
    countryNameEn: 'Japan',
    aliases: ['Japao'],
    latitude: 36,
    longitude: 138,
  },
  {
    countryNamePt: 'Austrália',
    countryNameEn: 'Australia',
    aliases: ['Australia'],
    latitude: -25,
    longitude: 133,
  },
  {
    countryNamePt: 'Indonésia',
    countryNameEn: 'Indonesia',
    aliases: ['Indonesia'],
    latitude: -2,
    longitude: 118,
  },
  {
    countryNamePt: 'Tailândia',
    countryNameEn: 'Thailand',
    aliases: ['Tailandia'],
    latitude: 15,
    longitude: 101,
  },
  {
    countryNamePt: 'Filipinas',
    countryNameEn: 'Philippines',
    aliases: [],
    latitude: 13,
    longitude: 122,
  },
  {
    countryNamePt: 'Madagascar',
    countryNameEn: 'Madagascar',
    aliases: [],
    latitude: -20,
    longitude: 47,
  },
  {
    countryNamePt: 'Quênia',
    countryNameEn: 'Kenya',
    aliases: ['Quenia'],
    latitude: 0.5,
    longitude: 37.8,
  },
  {
    countryNamePt: 'Etiópia',
    countryNameEn: 'Ethiopia',
    aliases: ['Etiopia'],
    latitude: 9,
    longitude: 40,
  },
  {
    countryNamePt: 'Espanha',
    countryNameEn: 'Spain',
    aliases: [],
    latitude: 40,
    longitude: -4,
  },
  {
    countryNamePt: 'Portugal',
    countryNameEn: 'Portugal',
    aliases: [],
    latitude: 39.5,
    longitude: -8,
  },
  {
    countryNamePt: 'Itália',
    countryNameEn: 'Italy',
    aliases: ['Italia'],
    latitude: 42.5,
    longitude: 12.5,
  },
  {
    countryNamePt: 'França',
    countryNameEn: 'France',
    aliases: ['Franca'],
    latitude: 46,
    longitude: 2,
  },
  {
    countryNamePt: 'Reino Unido',
    countryNameEn: 'United Kingdom',
    aliases: ['UK', 'Great Britain', 'Inglaterra'],
    latitude: 54,
    longitude: -2,
  },
  {
    countryNamePt: 'Alemanha',
    countryNameEn: 'Germany',
    aliases: [],
    latitude: 51,
    longitude: 10,
  },
  {
    countryNamePt: 'Áustria',
    countryNameEn: 'Austria',
    aliases: ['Austria'],
    latitude: 47.5,
    longitude: 14.5,
  },
  {
    countryNamePt: 'Finlândia',
    countryNameEn: 'Finland',
    aliases: ['Finlandia'],
    latitude: 64,
    longitude: 26,
  },
]

export const getCountryNameOptions = (language: CountryLanguage) =>
  countryCentroids.map((country) =>
    language === 'pt' ? country.countryNamePt : country.countryNameEn,
  )

export const getCountryDisplayName = (
  country: CountryCentroid,
  language: CountryLanguage,
) => (language === 'pt' ? country.countryNamePt : country.countryNameEn)

export const findCountryCentroidByName = (query: string) => {
  const normalizedQuery = normalizeCountryName(query)

  if (!normalizedQuery) {
    return undefined
  }

  return countryCentroids.find((country) => {
    const searchableNames = [
      country.countryNamePt,
      country.countryNameEn,
      ...country.aliases,
    ]

    return searchableNames.some(
      (name) => normalizeCountryName(name) === normalizedQuery,
    )
  })
}
