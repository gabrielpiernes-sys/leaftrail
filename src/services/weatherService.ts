export type WeatherContext = {
  plantId: string
  temperature: number | null
  precipitation: number | null
  isRaining: boolean
  fetchedAt: string
  error?: string
}

type WeatherLocation = {
  plantId: string
  latitude: number
  longitude: number
}

type OpenMeteoCurrentWeather = {
  time?: string
  temperature_2m?: number
  precipitation?: number
  rain?: number
  showers?: number
}

type OpenMeteoResponse = {
  current?: OpenMeteoCurrentWeather
}

const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'

const toNumberOrNull = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? value : null

const createWeatherUrl = ({ latitude, longitude }: WeatherLocation) => {
  const weatherUrl = new URL(OPEN_METEO_URL)

  weatherUrl.searchParams.set('latitude', String(latitude))
  weatherUrl.searchParams.set('longitude', String(longitude))
  weatherUrl.searchParams.set(
    'current',
    'temperature_2m,precipitation,rain,showers',
  )
  weatherUrl.searchParams.set('timezone', 'auto')
  weatherUrl.searchParams.set('forecast_days', '1')

  return weatherUrl
}

export const fetchWeatherContext = async (
  location: WeatherLocation,
): Promise<WeatherContext> => {
  const fetchedAt = new Date().toISOString()

  try {
    const response = await fetch(createWeatherUrl(location))

    if (!response.ok) {
      throw new Error(`Open-Meteo returned ${response.status}`)
    }

    const data = (await response.json()) as OpenMeteoResponse
    const currentWeather = data.current

    if (!currentWeather) {
      throw new Error('Open-Meteo response did not include current weather')
    }

    const temperature = toNumberOrNull(currentWeather.temperature_2m)
    const precipitation = toNumberOrNull(currentWeather.precipitation)
    const rain = toNumberOrNull(currentWeather.rain)
    const showers = toNumberOrNull(currentWeather.showers)
    const precipitationSignals = [precipitation, rain, showers]
    const isRaining = precipitationSignals.some(
      (weatherValue) => weatherValue !== null && weatherValue > 0,
    )

    return {
      plantId: location.plantId,
      temperature,
      precipitation,
      isRaining,
      fetchedAt,
    }
  } catch {
    return {
      plantId: location.plantId,
      temperature: null,
      precipitation: null,
      isRaining: false,
      fetchedAt,
      error: 'Não foi possível buscar o clima agora.',
    }
  }
}

export const fetchWeatherContexts = (locations: WeatherLocation[]) =>
  Promise.all(locations.map((location) => fetchWeatherContext(location)))
