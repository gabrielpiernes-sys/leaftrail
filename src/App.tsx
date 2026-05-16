import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  MapContainer,
  Marker,
  Popup,
  TileLayer,
  Tooltip,
  useMapEvents,
} from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './App.css'
import {
  findCountryCentroidByName,
  getCountryDisplayName,
  getCountryNameOptions,
} from './data/countryCentroids'
import { translations, LANGUAGE_STORAGE_KEY, type Language } from './i18n/translations'
import { deletePlantPhoto, getPlantPhoto, savePlantPhoto } from './services/photoStorage'
import {
  fetchWeatherContexts,
  type WeatherContext,
} from './services/weatherService'
import {
  searchPlantData,
  type PlantSearchResult,
} from './services/plantSearchService'
import {
  clearLocalPlants,
  createPlant as createStoredPlant,
  deletePlant as deleteStoredPlant,
  importPlantsToAccount,
  loadPlants,
  readLocalPlants,
  updatePlant as updateStoredPlant,
  writeLocalPlants,
} from './services/plantRepository'
import { isSupabaseConfigured, supabase } from './services/supabaseClient'
import type { Plant } from './types/plant'

type PlantForm = {
  name: string
  scientificName: string
  locationInHome: string
  wateringIntervalDays: string
  lastWateredAt: string
  fertilizingIntervalDays: string
  notes: string
  nativeRegionName: string
  nativeCountry: string
  nativeLatitude: string
  nativeLongitude: string
  photoId: string
}

type AuthMode = 'closed' | 'sign-in' | 'sign-up'

type AuthForm = {
  displayName: string
  email: string
  password: string
}

type UserProfile = {
  displayName: string
  email: string
}

type TaskType = 'watering' | 'fertilizing'
type TaskStatus = 'today' | 'late' | 'future'
type WateringStatus = 'today' | 'late' | 'ok'

type CareTask = {
  id: string
  plantId: string
  plantName: string
  plantPhotoId?: string
  plantPhotoDataUrl?: string
  type: TaskType
  dueDate: string
  status: TaskStatus
}

type TaskGroup = {
  date: string
  tasks: CareTask[]
}

type MappedPlant = Plant & {
  nativeLatitude: number
  nativeLongitude: number
}

const APP_NAME = 'LeafTrail'

const readSavedLanguage = (): Language => {
  const savedLanguage = localStorage.getItem(LANGUAGE_STORAGE_KEY)
  return savedLanguage === 'en' || savedLanguage === 'pt'
    ? savedLanguage
    : 'pt'
}

const dateToInputDate = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')

  return `${year}-${month}-${day}`
}

const todayAsInputDate = () => dateToInputDate(new Date())

const createEmptyForm = (): PlantForm => ({
  name: '',
  scientificName: '',
  locationInHome: '',
  wateringIntervalDays: '7',
  lastWateredAt: todayAsInputDate(),
  fertilizingIntervalDays: '',
  notes: '',
  nativeRegionName: '',
  nativeCountry: '',
  nativeLatitude: '',
  nativeLongitude: '',
  photoId: '',
})

const plantToForm = (plant: Plant): PlantForm => ({
  name: plant.name,
  scientificName: plant.scientificName ?? '',
  locationInHome: plant.locationInHome,
  wateringIntervalDays: String(plant.wateringIntervalDays),
  lastWateredAt: plant.lastWateredAt,
  fertilizingIntervalDays: plant.fertilizingIntervalDays
    ? String(plant.fertilizingIntervalDays)
    : '',
  notes: plant.notes ?? '',
  nativeRegionName: plant.nativeRegionName ?? '',
  nativeCountry: plant.nativeCountry ?? '',
  nativeLatitude:
    plant.nativeLatitude === undefined ? '' : String(plant.nativeLatitude),
  nativeLongitude:
    plant.nativeLongitude === undefined ? '' : String(plant.nativeLongitude),
  photoId: plant.photoId ?? '',
})

const optionalNumberFromForm = (value: string) => {
  if (value.trim() === '') {
    return undefined
  }

  const parsedValue = Number(value)
  return Number.isFinite(parsedValue) ? parsedValue : undefined
}

const formToPlant = (
  form: PlantForm,
  existingPlant?: Plant,
  photoId?: string,
  photoDataUrl?: string,
): Plant => ({
  id: existingPlant?.id ?? createPlantId(),
  name: form.name.trim(),
  scientificName: form.scientificName.trim() || undefined,
  locationInHome: form.locationInHome.trim(),
  wateringIntervalDays: Number(form.wateringIntervalDays),
  lastWateredAt: form.lastWateredAt,
  fertilizingIntervalDays: form.fertilizingIntervalDays
    ? Number(form.fertilizingIntervalDays)
    : undefined,
  lastFertilizedAt: existingPlant?.lastFertilizedAt,
  notes: form.notes.trim() || undefined,
  nativeRegionName: form.nativeRegionName.trim() || undefined,
  nativeCountry: form.nativeCountry.trim() || undefined,
  nativeLatitude: optionalNumberFromForm(form.nativeLatitude),
  nativeLongitude: optionalNumberFromForm(form.nativeLongitude),
  photoId,
  photoDataUrl,
})

const createPlantId = () => {
  if ('randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return String(Date.now())
}

const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  )

const parseInputDate = (date: string) => {
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day)
}

const formatDate = (date: string, language: Language) =>
  parseInputDate(date).toLocaleDateString(language === 'pt' ? 'pt-BR' : 'en-US')

const addDays = (date: string, days: number) => {
  const nextDate = parseInputDate(date)
  nextDate.setDate(nextDate.getDate() + days)
  return nextDate
}

const compareInputDates = (firstDate: string, secondDate: string) =>
  parseInputDate(firstDate).getTime() - parseInputDate(secondDate).getTime()

const getWateringDueDate = (plant: Plant) =>
  dateToInputDate(addDays(plant.lastWateredAt, plant.wateringIntervalDays))

const getFertilizingDueDate = (plant: Plant) => {
  if (!plant.fertilizingIntervalDays) {
    return undefined
  }

  const lastFertilizedAt = plant.lastFertilizedAt ?? plant.lastWateredAt
  return dateToInputDate(addDays(lastFertilizedAt, plant.fertilizingIntervalDays))
}

const getTaskStatus = (dueDate: string): TaskStatus => {
  const dateComparison = compareInputDates(dueDate, todayAsInputDate())

  if (dateComparison < 0) {
    return 'late'
  }

  if (dateComparison === 0) {
    return 'today'
  }

  return 'future'
}

const getWateringStatus = (plant: Plant): WateringStatus => {
  const taskStatus = getTaskStatus(getWateringDueDate(plant))

  if (taskStatus === 'late') {
    return 'late'
  }

  if (taskStatus === 'today') {
    return 'today'
  }

  return 'ok'
}

const createCareTasks = (plants: Plant[]): CareTask[] =>
  plants
    .flatMap((plant) => {
      const wateringDueDate = getWateringDueDate(plant)
      const plantTasks: CareTask[] = [
        {
          id: `${plant.id}-watering`,
          plantId: plant.id,
          plantName: plant.name,
          plantPhotoId: plant.photoId,
          plantPhotoDataUrl: plant.photoDataUrl,
          type: 'watering',
          dueDate: wateringDueDate,
          status: getTaskStatus(wateringDueDate),
        },
      ]

      const fertilizingDueDate = getFertilizingDueDate(plant)

      if (fertilizingDueDate) {
        plantTasks.push({
          id: `${plant.id}-fertilizing`,
          plantId: plant.id,
          plantName: plant.name,
          plantPhotoId: plant.photoId,
          plantPhotoDataUrl: plant.photoDataUrl,
          type: 'fertilizing',
          dueDate: fertilizingDueDate,
          status: getTaskStatus(fertilizingDueDate),
        })
      }

      return plantTasks
    })
    .sort((firstTask, secondTask) => {
      const dateComparison = compareInputDates(
        firstTask.dueDate,
        secondTask.dueDate,
      )

      if (dateComparison !== 0) {
        return dateComparison
      }

      return firstTask.plantName.localeCompare(secondTask.plantName)
    })

const isInNextSevenDays = (dueDate: string) => {
  const today = todayAsInputDate()
  const lastDayInRange = dateToInputDate(addDays(today, 7))

  return (
    compareInputDates(dueDate, today) > 0 &&
    compareInputDates(dueDate, lastDayInRange) <= 0
  )
}

const groupTasksByDate = (tasks: CareTask[]): TaskGroup[] => {
  const groupedTasks = new Map<string, CareTask[]>()

  tasks.forEach((task) => {
    const tasksForDate = groupedTasks.get(task.dueDate) ?? []
    groupedTasks.set(task.dueDate, [...tasksForDate, task])
  })

  return Array.from(groupedTasks.entries()).map(([date, groupedTaskList]) => ({
    date,
    tasks: groupedTaskList,
  }))
}

const isMappedPlant = (plant: Plant): plant is MappedPlant =>
  typeof plant.nativeLatitude === 'number' &&
  typeof plant.nativeLongitude === 'number' &&
  Number.isFinite(plant.nativeLatitude) &&
  Number.isFinite(plant.nativeLongitude) &&
  plant.nativeLatitude >= -90 &&
  plant.nativeLatitude <= 90 &&
  plant.nativeLongitude >= -180 &&
  plant.nativeLongitude <= 180

const getMapCenter = (plants: MappedPlant[]): [number, number] => {
  if (plants.length === 0) {
    return [15, 0]
  }

  const totals = plants.reduce(
    (currentTotals, plant) => ({
      latitude: currentTotals.latitude + plant.nativeLatitude,
      longitude: currentTotals.longitude + plant.nativeLongitude,
    }),
    { latitude: 0, longitude: 0 },
  )

  return [
    totals.latitude / plants.length,
    totals.longitude / plants.length,
  ]
}

const formatDateTime = (date: string, language: Language) =>
  new Date(date).toLocaleString(language === 'pt' ? 'pt-BR' : 'en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  })

const formatWeatherValue = (
  value: number | null,
  unit: string,
  unavailableLabel: string,
) => (value === null ? unavailableLabel : `${value.toFixed(1)} ${unit}`)

const fillEmptyFieldsWithSearchResult = (
  currentForm: PlantForm,
  searchResult: PlantSearchResult,
): PlantForm => ({
  ...currentForm,
  scientificName:
    currentForm.scientificName || searchResult.scientificName || '',
  nativeRegionName:
    currentForm.nativeRegionName || searchResult.nativeRegionName || '',
  nativeCountry: currentForm.nativeCountry || searchResult.nativeCountry || '',
  nativeLatitude:
    currentForm.nativeLatitude ||
    (searchResult.nativeLatitude === undefined
      ? ''
      : String(searchResult.nativeLatitude)),
  nativeLongitude:
    currentForm.nativeLongitude ||
    (searchResult.nativeLongitude === undefined
      ? ''
      : String(searchResult.nativeLongitude)),
})

const readFileAsDataUrl = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()

    reader.onerror = () => reject(reader.error)
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result)
        return
      }

      reject(new Error('Unsupported file result'))
    }

    reader.readAsDataURL(file)
  })

const createPlantMapIcon = (isRaining: boolean, needsWater: boolean) => {
  const indicators = [isRaining ? '🌧️' : '', needsWater ? '💧' : '']
    .filter(Boolean)
    .join('')

  return L.divIcon({
    className: 'plant-map-marker',
    html: `
      <div class="plant-pin-wrap">
        <div class="plant-pin-indicators">${indicators}</div>
        <div class="plant-pin-face"><span>🌱</span></div>
      </div>
    `,
    iconSize: [58, 58],
    iconAnchor: [29, 46],
    popupAnchor: [0, -44],
  })
}

const statusToClassName = (status: WateringStatus | TaskStatus) => {
  if (status === 'late') {
    return 'status-late'
  }

  if (status === 'today') {
    return 'status-today'
  }

  return 'status-ok'
}

const confidenceLabel = (
  confidence: PlantSearchResult['confidence'],
  language: Language,
) => {
  if (language === 'pt') {
    return confidence
  }

  const confidenceLabels = {
    alta: 'high',
    média: 'medium',
    baixa: 'low',
  } satisfies Record<PlantSearchResult['confidence'], string>

  return confidenceLabels[confidence]
}

type PlantPhotoProps = {
  alt: string
  className?: string
  genericLabel: string
  photoUrl?: string
}

function PlantPhoto({
  alt,
  className = '',
  genericLabel,
  photoUrl,
}: PlantPhotoProps) {
  if (photoUrl) {
    return <img alt={alt} className={`plant-photo ${className}`} src={photoUrl} />
  }

  return (
    <div
      aria-label={genericLabel}
      className={`plant-photo plant-photo-placeholder ${className}`}
      role="img"
    >
      <LeafTrailLogo className="plant-photo-logo" />
    </div>
  )
}

type LeafTrailLogoProps = {
  className?: string
}

function LeafTrailLogo({ className = '' }: LeafTrailLogoProps) {
  return (
    <svg
      aria-hidden="true"
      className={`leaftrail-logo ${className}`}
      focusable="false"
      viewBox="0 0 64 72"
    >
      <path
        className="leaftrail-logo-pin"
        d="M32 69c-2.6-9.6-13.4-16.4-13.4-30.8C18.6 27.7 24.3 18 32 18s13.4 9.7 13.4 20.2C45.4 52.6 34.6 59.4 32 69Z"
      />
      <path
        className="leaftrail-logo-leaf"
        d="M33.1 7.4c13.7 1.8 22.8 11 22.1 22.4-.7 12.1-11.9 21.8-25.5 20.4C18.2 49 9.7 40.8 8.8 29.6c8.4.5 16.8-2.5 24.3-22.2Z"
      />
      <path
        className="leaftrail-logo-vein"
        d="M31.8 49.4c1.1-11.5 5.8-21.6 14.1-30.1"
      />
      <circle className="leaftrail-logo-dot" cx="31.7" cy="38.6" r="5.6" />
    </svg>
  )
}

type MapClickPickerProps = {
  isActive: boolean
  onPick: (latitude: number, longitude: number) => void
}

function MapClickPicker({ isActive, onPick }: MapClickPickerProps) {
  useMapEvents({
    click(event) {
      if (!isActive) {
        return
      }

      onPick(
        Number(event.latlng.lat.toFixed(4)),
        Number(event.latlng.lng.toFixed(4)),
      )
    },
  })

  return null
}

function App() {
  const [language, setLanguage] = useState<Language>(readSavedLanguage)
  const [plants, setPlants] = useState<Plant[]>(readLocalPlants)
  const [form, setForm] = useState<PlantForm>(createEmptyForm)
  const [editingPlantId, setEditingPlantId] = useState<string | null>(null)
  const [session, setSession] = useState<Session | null>(null)
  const [authMode, setAuthMode] = useState<AuthMode>('closed')
  const [authForm, setAuthForm] = useState<AuthForm>({
    displayName: '',
    email: '',
    password: '',
  })
  const [authMessage, setAuthMessage] = useState('')
  const [isAuthLoading, setIsAuthLoading] = useState(false)
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [localImportCount, setLocalImportCount] = useState(0)
  const [isImportingLocalPlants, setIsImportingLocalPlants] = useState(false)
  const [weatherByPlantId, setWeatherByPlantId] = useState<
    Record<string, WeatherContext>
  >({})
  const [isWeatherLoading, setIsWeatherLoading] = useState(false)
  const [isPlantSearchLoading, setIsPlantSearchLoading] = useState(false)
  const [isSavingPlant, setIsSavingPlant] = useState(false)
  const [plantSearchResult, setPlantSearchResult] =
    useState<PlantSearchResult | null>(null)
  const [plantSearchMessage, setPlantSearchMessage] = useState('')
  const [photoById, setPhotoById] = useState<Record<string, string>>({})
  const [formPhotoPreview, setFormPhotoPreview] = useState('')
  const [formPhotoIsNew, setFormPhotoIsNew] = useState(false)
  const [formPhotoWasRemoved, setFormPhotoWasRemoved] = useState(false)
  const [photoMessage, setPhotoMessage] = useState('')
  const [countryCoordinateStatus, setCountryCoordinateStatus] = useState<
    'idle' | 'applied' | 'not-found'
  >('idle')
  const [isPickingMapLocation, setIsPickingMapLocation] = useState(false)
  const [mapPickCompleted, setMapPickCompleted] = useState(false)
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false)

  const t = translations[language]
  const userId = session?.user.id
  const countryNameOptions = useMemo(
    () => getCountryNameOptions(language),
    [language],
  )

  useEffect(() => {
    if (!userId) {
      writeLocalPlants(plants)
    }
  }, [plants, userId])

  useEffect(() => {
    if (!supabase) {
      return
    }

    const supabaseClient = supabase
    let isActive = true

    const loadInitialSession = async () => {
      const { data } = await supabaseClient.auth.getSession()

      if (isActive) {
        setSession(data.session)
      }
    }

    void loadInitialSession()

    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })

    return () => {
      isActive = false
      subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    let isActive = true

    const loadAccountData = async () => {
      if (!userId) {
        const localPlants = readLocalPlants()

        if (isActive) {
          setPlants(localPlants)
          setProfile(null)
          setLocalImportCount(0)
        }
        return
      }

      try {
        const [savedPlants, profileResponse] = await Promise.all([
          loadPlants(userId),
          supabase
            ?.from('profiles')
            .select('display_name')
            .eq('id', userId)
            .single(),
        ])
        const localPlants = readLocalPlants()

        if (!isActive) {
          return
        }

        setPlants(savedPlants)
        setProfile({
          displayName:
            profileResponse?.data?.display_name ??
            session?.user.user_metadata.display_name ??
            session?.user.email ??
            '',
          email: session?.user.email ?? '',
        })
        setLocalImportCount(localPlants.length)
        setAuthMode('closed')
        setAuthMessage('')
      } catch {
        if (isActive) {
          setAuthMessage(t.syncError)
        }
      }
    }

    void loadAccountData()

    return () => {
      isActive = false
    }
  }, [session?.user.email, session?.user.user_metadata.display_name, t.syncError, userId])

  useEffect(() => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language)
    document.documentElement.lang = language === 'pt' ? 'pt-BR' : 'en'
    document.title = APP_NAME
  }, [language])

  useEffect(() => {
    if (!isAccountMenuOpen) {
      return
    }

    const handleEscapeKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false)
      }
    }

    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', handleEscapeKey)

    return () => {
      document.body.style.overflow = ''
      window.removeEventListener('keydown', handleEscapeKey)
    }
  }, [isAccountMenuOpen])

  useEffect(() => {
    let isActive = true
    const photoIds = Array.from(
      new Set(
        plants
          .map((plant) => plant.photoId)
          .filter((photoId): photoId is string => Boolean(photoId)),
      ),
    )

    if (photoIds.length === 0) {
      return
    }

    const loadPhotos = async () => {
      const photoEntries = await Promise.all(
        photoIds.map(async (photoId) => {
          const dataUrl = await getPlantPhoto(photoId).catch(() => undefined)
          return [photoId, dataUrl] as const
        }),
      )

      if (!isActive) {
        return
      }

      setPhotoById(
        Object.fromEntries(
          photoEntries.filter(
            (entry): entry is readonly [string, string] =>
              typeof entry[1] === 'string',
          ),
        ),
      )
    }

    void loadPhotos()

    return () => {
      isActive = false
    }
  }, [plants])

  const totalPlants = useMemo(() => plants.length, [plants])
  const mappedPlants = useMemo(() => plants.filter(isMappedPlant), [plants])
  const mapCenter = useMemo(() => getMapCenter(mappedPlants), [mappedPlants])
  const careTasks = useMemo(() => createCareTasks(plants), [plants])
  const todayTasks = useMemo(
    () =>
      careTasks.filter(
        (task) => task.status === 'today' || task.status === 'late',
      ),
    [careTasks],
  )
  const nextSevenDayTaskGroups = useMemo(
    () =>
      groupTasksByDate(
        careTasks.filter((task) => isInNextSevenDays(task.dueDate)),
      ),
    [careTasks],
  )
  const latestWeatherFetchedAt = useMemo(() => {
    const fetchedAtValues = mappedPlants
      .map((plant) => weatherByPlantId[plant.id]?.fetchedAt)
      .filter((fetchedAt): fetchedAt is string => Boolean(fetchedAt))

    if (fetchedAtValues.length === 0) {
      return undefined
    }

    return fetchedAtValues.sort().at(-1)
  }, [mappedPlants, weatherByPlantId])
  const shouldShowMap = mappedPlants.length > 0 || isPickingMapLocation
  const hasNativeCoordinates =
    form.nativeLatitude.trim() !== '' || form.nativeLongitude.trim() !== ''

  const resetFormExtras = () => {
    setPlantSearchResult(null)
    setPlantSearchMessage('')
    setPhotoMessage('')
    setFormPhotoPreview('')
    setFormPhotoIsNew(false)
    setFormPhotoWasRemoved(false)
    setCountryCoordinateStatus('idle')
    setIsPickingMapLocation(false)
    setMapPickCompleted(false)
  }

  const updateFormField = (field: keyof PlantForm, value: string) => {
    setForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))

    if (
      field === 'nativeLatitude' ||
      field === 'nativeLongitude' ||
      field === 'nativeCountry'
    ) {
      setCountryCoordinateStatus('idle')
      setMapPickCompleted(false)
    }
  }

  const updateNativeCountry = (value: string) => {
    const countryCentroid = findCountryCentroidByName(value)
    const canFillCoordinates =
      form.nativeLatitude.trim() === '' && form.nativeLongitude.trim() === ''

    if (!value.trim()) {
      setCountryCoordinateStatus('idle')
    } else if (!countryCentroid) {
      setCountryCoordinateStatus('not-found')
    } else if (canFillCoordinates) {
      setCountryCoordinateStatus('applied')
    } else {
      setCountryCoordinateStatus('idle')
    }

    setForm((currentForm) => {
      const nextForm = {
        ...currentForm,
        nativeCountry: value,
      }

      if (countryCentroid && canFillCoordinates) {
        nextForm.nativeLatitude = String(countryCentroid.latitude)
        nextForm.nativeLongitude = String(countryCentroid.longitude)
      }

      return nextForm
    })
  }

  const applyCountryCoordinates = (overwriteCoordinates: boolean) => {
    const countryCentroid = findCountryCentroidByName(form.nativeCountry)

    if (!countryCentroid) {
      setCountryCoordinateStatus('not-found')
      return
    }

    const canFillCoordinates =
      overwriteCoordinates ||
      (form.nativeLatitude.trim() === '' && form.nativeLongitude.trim() === '')

    if (!canFillCoordinates) {
      setCountryCoordinateStatus('idle')
      return
    }

    setForm((currentForm) => ({
      ...currentForm,
      nativeCountry: getCountryDisplayName(countryCentroid, language),
      nativeLatitude: String(countryCentroid.latitude),
      nativeLongitude: String(countryCentroid.longitude),
    }))
    setCountryCoordinateStatus('applied')
    setMapPickCompleted(false)
  }

  const handleMapLocationPick = (latitude: number, longitude: number) => {
    setForm((currentForm) => ({
      ...currentForm,
      nativeLatitude: String(latitude),
      nativeLongitude: String(longitude),
    }))
    setIsPickingMapLocation(false)
    setMapPickCompleted(true)
    setCountryCoordinateStatus('idle')
  }

  const startMapLocationPick = () => {
    setIsPickingMapLocation(true)
    setMapPickCompleted(false)

    requestAnimationFrame(() => {
      document
        .getElementById('world-map-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const handlePhotoChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const selectedPhoto = event.target.files?.[0]
    event.target.value = ''

    if (!selectedPhoto) {
      return
    }

    setPhotoMessage('')

    try {
      const photoDataUrl = await readFileAsDataUrl(selectedPhoto)
      setFormPhotoPreview(photoDataUrl)
      setFormPhotoIsNew(true)
      setFormPhotoWasRemoved(false)
    } catch {
      setPhotoMessage(t.readPhotoError)
    }
  }

  const removeFormPhoto = () => {
    setFormPhotoPreview('')
    setFormPhotoIsNew(false)
    setFormPhotoWasRemoved(Boolean(form.photoId))
    setForm((currentForm) => ({
      ...currentForm,
      photoId: '',
    }))
  }

  const updateAuthFormField = (field: keyof AuthForm, value: string) => {
    setAuthForm((currentForm) => ({
      ...currentForm,
      [field]: value,
    }))
  }

  const handleAuthSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!supabase || !isSupabaseConfigured) {
      setAuthMessage(t.supabaseNotConfigured)
      return
    }

    setIsAuthLoading(true)
    setAuthMessage('')

    try {
      if (authMode === 'sign-up') {
        const { data, error } = await supabase.auth.signUp({
          email: authForm.email,
          password: authForm.password,
          options: {
            data: {
              display_name: authForm.displayName,
            },
          },
        })

        if (error) {
          throw error
        }

        if (data.session && data.user) {
          await supabase.from('profiles').upsert({
            id: data.user.id,
            display_name: authForm.displayName,
          })
        }

        setAuthMessage(t.authSuccessCreate)
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: authForm.email,
          password: authForm.password,
        })

        if (error) {
          throw error
        }
      }

      setAuthForm({
        displayName: '',
        email: '',
        password: '',
      })
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : t.authErrorGeneric)
    } finally {
      setIsAuthLoading(false)
    }
  }

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut()
    }

    setSession(null)
    setPlants(readLocalPlants())
    setProfile(null)
    setAuthMode('closed')
    setAuthMessage('')
    setIsAccountMenuOpen(false)
  }

  const continueWithoutAccount = () => {
    setAuthMode('closed')
    setAuthMessage(t.authLocalMode)
    setIsAccountMenuOpen(false)
  }

  const importLocalPlants = async () => {
    if (!userId || isImportingLocalPlants) {
      return
    }

    const localPlants = readLocalPlants()

    if (localPlants.length === 0) {
      setLocalImportCount(0)
      return
    }

    setIsImportingLocalPlants(true)
    setAuthMessage('')

    try {
      const plantsWithPhotos = await Promise.all(
        localPlants.map(async (plant) => ({
          ...plant,
          id: isUuid(plant.id) ? plant.id : createPlantId(),
          photoId: undefined,
          photoDataUrl:
            plant.photoDataUrl ??
            (plant.photoId
              ? await getPlantPhoto(plant.photoId).catch(() => undefined)
              : undefined),
        })),
      )
      await importPlantsToAccount(plantsWithPhotos, userId)
      const onlinePlants = await loadPlants(userId)
      setPlants(onlinePlants)
      setAuthMessage(t.importSuccess)

      if (window.confirm(t.clearLocalPlantsQuestion)) {
        clearLocalPlants()
        await Promise.all(
          localPlants
            .map((plant) => plant.photoId)
            .filter((photoId): photoId is string => Boolean(photoId))
            .map((photoId) => deletePlantPhoto(photoId).catch(() => undefined)),
        )
        setLocalImportCount(0)
      } else {
        setLocalImportCount(localPlants.length)
      }
    } catch {
      setAuthMessage(t.syncError)
    } finally {
      setIsImportingLocalPlants(false)
    }
  }

  const taskTypeLabel = (type: TaskType) =>
    type === 'watering' ? t.watering : t.fertilizing

  const taskButtonLabel = (type: TaskType) =>
    type === 'watering' ? t.completeWatering : t.completeFertilizing

  const taskStatusLabel = (status: TaskStatus) => {
    if (status === 'late') {
      return t.lateStatus
    }

    if (status === 'today') {
      return t.todayStatus
    }

    return t.futureStatus
  }

  const wateringStatusLabel = (status: WateringStatus) => {
    if (status === 'late') {
      return t.lateStatus
    }

    if (status === 'today') {
      return t.waterTodayStatus
    }

    return t.okStatus
  }

  const weatherStatusLabel = (weatherContext?: WeatherContext) => {
    if (!weatherContext) {
      return t.weatherNotUpdated
    }

    if (weatherContext.error) {
      return t.climateUnavailable
    }

    return weatherContext.isRaining ? t.rainDetected : t.noRainNow
  }

  const wateringContextLabel = (status: WateringStatus) => {
    if (status === 'late') {
      return t.waterLate
    }

    if (status === 'today') {
      return t.needsWaterToday
    }

    return t.okStatus
  }

  const handlePlantSearch = async () => {
    const searchTerm = form.name.trim()

    setPlantSearchResult(null)

    if (!searchTerm) {
      setPlantSearchMessage(t.searchNameFirst)
      return
    }

    setIsPlantSearchLoading(true)
    setPlantSearchMessage('')

    try {
      const searchResult = await searchPlantData(searchTerm)

      if (!searchResult) {
        setPlantSearchMessage(t.noReliableData)
        return
      }

      setPlantSearchResult(searchResult)
      setPlantSearchMessage('')
      setForm((currentForm) =>
        fillEmptyFieldsWithSearchResult(currentForm, searchResult),
      )
    } finally {
      setIsPlantSearchLoading(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (isSavingPlant) {
      return
    }

    setIsSavingPlant(true)
    setPhotoMessage('')

    try {
      const existingPlant = editingPlantId
        ? plants.find((plant) => plant.id === editingPlantId)
        : undefined
      let nextPhotoId = userId ? undefined : existingPlant?.photoId
      let nextPhotoDataUrl = userId ? existingPlant?.photoDataUrl : undefined

      if (userId) {
        if (formPhotoWasRemoved) {
          nextPhotoDataUrl = undefined
        } else if (formPhotoIsNew && formPhotoPreview) {
          nextPhotoDataUrl = formPhotoPreview
        }
      } else {
        if (formPhotoWasRemoved) {
          nextPhotoId = undefined
        }

        if (formPhotoIsNew && formPhotoPreview) {
          nextPhotoId = await savePlantPhoto(formPhotoPreview)

          if (existingPlant?.photoId) {
            await deletePlantPhoto(existingPlant.photoId).catch(() => undefined)
          }
        } else if (formPhotoWasRemoved && existingPlant?.photoId) {
          await deletePlantPhoto(existingPlant.photoId).catch(() => undefined)
        }
      }

      if (editingPlantId && existingPlant) {
        const nextPlant = formToPlant(
          form,
          existingPlant,
          nextPhotoId,
          nextPhotoDataUrl,
        )
        const savedPlant = await updateStoredPlant(nextPlant, userId)

        setPlants((currentPlants) =>
          currentPlants.map((plant) =>
            plant.id === editingPlantId ? savedPlant : plant,
          ),
        )
        setWeatherByPlantId((currentWeather) => {
          const updatedWeather = { ...currentWeather }
          delete updatedWeather[editingPlantId]
          return updatedWeather
        })
        setEditingPlantId(null)
        setForm(createEmptyForm())
        resetFormExtras()
        return
      }

      const newPlant = formToPlant(form, undefined, nextPhotoId, nextPhotoDataUrl)
      const savedPlant = await createStoredPlant(newPlant, userId)
      setPlants((currentPlants) => [savedPlant, ...currentPlants])
      setForm(createEmptyForm())
      resetFormExtras()
    } catch {
      setAuthMessage(userId ? t.syncError : t.authErrorGeneric)
    } finally {
      setIsSavingPlant(false)
    }
  }

  const startEditingPlant = (plant: Plant) => {
    setEditingPlantId(plant.id)
    setForm(plantToForm(plant))
    setPlantSearchResult(null)
    setPlantSearchMessage('')
    setPhotoMessage('')
    setFormPhotoIsNew(false)
    setFormPhotoWasRemoved(false)
    setCountryCoordinateStatus('idle')
    setIsPickingMapLocation(false)
    setMapPickCompleted(false)

    if (plant.photoDataUrl) {
      setFormPhotoPreview(plant.photoDataUrl)
    } else if (plant.photoId) {
      setFormPhotoPreview(photoById[plant.photoId] ?? '')

      if (!photoById[plant.photoId]) {
        void getPlantPhoto(plant.photoId).then((photoDataUrl) => {
          setFormPhotoPreview(photoDataUrl ?? '')
        })
      }
    } else {
      setFormPhotoPreview('')
    }

    requestAnimationFrame(() => {
      document
        .getElementById('plant-form')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  const cancelEditing = () => {
    setEditingPlantId(null)
    setForm(createEmptyForm())
    resetFormExtras()
  }

  const removePlant = async (plantId: string) => {
    const plantToRemove = plants.find((plant) => plant.id === plantId)
    const plantName = plantToRemove?.name ?? 'esta planta'
    const shouldRemove = window.confirm(
      t.confirmRemove.replace('{name}', plantName),
    )

    if (!shouldRemove) {
      return
    }

    if (plantToRemove?.photoId) {
      void deletePlantPhoto(plantToRemove.photoId)
    }

    try {
      await deleteStoredPlant(plantId, userId)
    } catch {
      setAuthMessage(userId ? t.syncError : t.authErrorGeneric)
      return
    }

    setPlants((currentPlants) =>
      currentPlants.filter((plant) => plant.id !== plantId),
    )
    setWeatherByPlantId((currentWeather) => {
      const updatedWeather = { ...currentWeather }
      delete updatedWeather[plantId]
      return updatedWeather
    })

    if (editingPlantId === plantId) {
      cancelEditing()
    }
  }

  const markAsWateredToday = async (plantId: string) => {
    const plantToUpdate = plants.find((plant) => plant.id === plantId)

    if (!plantToUpdate) {
      return
    }

    const updatedPlant = {
      ...plantToUpdate,
      lastWateredAt: todayAsInputDate(),
    }

    try {
      const savedPlant = await updateStoredPlant(updatedPlant, userId)
      setPlants((currentPlants) =>
        currentPlants.map((plant) =>
          plant.id === plantId ? savedPlant : plant,
        ),
      )
    } catch {
      setAuthMessage(userId ? t.syncError : t.authErrorGeneric)
    }
  }

  const markAsFertilizedToday = async (plantId: string) => {
    const plantToUpdate = plants.find((plant) => plant.id === plantId)

    if (!plantToUpdate) {
      return
    }

    const updatedPlant = {
      ...plantToUpdate,
      lastFertilizedAt: todayAsInputDate(),
    }

    try {
      const savedPlant = await updateStoredPlant(updatedPlant, userId)
      setPlants((currentPlants) =>
        currentPlants.map((plant) =>
          plant.id === plantId ? savedPlant : plant,
        ),
      )
    } catch {
      setAuthMessage(userId ? t.syncError : t.authErrorGeneric)
    }
  }

  const completeTask = (task: CareTask) => {
    if (task.type === 'watering') {
      void markAsWateredToday(task.plantId)
      return
    }

    void markAsFertilizedToday(task.plantId)
  }

  const updateWeather = async () => {
    if (mappedPlants.length === 0 || isWeatherLoading) {
      return
    }

    setIsWeatherLoading(true)

    try {
      const weatherContexts = await fetchWeatherContexts(
        mappedPlants.map((plant) => ({
          plantId: plant.id,
          latitude: plant.nativeLatitude,
          longitude: plant.nativeLongitude,
        })),
      )

      setWeatherByPlantId((currentWeather) => ({
        ...currentWeather,
        ...Object.fromEntries(
          weatherContexts.map((weatherContext) => [
            weatherContext.plantId,
            weatherContext,
          ]),
        ),
      }))
    } finally {
      setIsWeatherLoading(false)
    }
  }

  return (
    <main className="app">
      <section className="hero">
        <div className="brand-lockup">
          <div className="plant-mark" aria-hidden="true">
            <LeafTrailLogo />
          </div>

          <div className="hero-copy">
            <h1>{APP_NAME}</h1>
            <p className="intro">{t.appTagline}</p>
          </div>
        </div>

        <button
          aria-controls="account-menu"
          aria-expanded={isAccountMenuOpen}
          aria-label={t.menuOpenLabel}
          className="menu-button"
          type="button"
          onClick={() => setIsAccountMenuOpen(true)}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
      </section>

      <div
        aria-hidden={!isAccountMenuOpen}
        className={
          isAccountMenuOpen
            ? 'account-menu-layer account-menu-layer-open'
            : 'account-menu-layer'
        }
      >
        <button
          aria-label={t.menuCloseLabel}
          className="account-menu-overlay"
          type="button"
          onClick={() => setIsAccountMenuOpen(false)}
        ></button>

        <aside
          aria-label={t.menuTitle}
          aria-modal="true"
          className="account-drawer"
          id="account-menu"
          role="dialog"
        >
          <div className="account-drawer-header">
            <div>
              <p className="section-kicker">{t.menuTitle}</p>
              <h2>{userId && profile ? t.profile : t.menuAccountTitle}</h2>
            </div>

            <button
              aria-label={t.menuCloseLabel}
              className="drawer-close-button"
              type="button"
              onClick={() => setIsAccountMenuOpen(false)}
            >
              ×
            </button>
          </div>

          <section className="auth-panel" aria-label={t.profile}>
          {userId && profile ? (
            <>
              <div className="profile-summary">
                <span>{t.profile}</span>
                <strong>{profile.displayName || profile.email}</strong>
                <p>{profile.email}</p>
              </div>

              <button className="ghost-button" type="button" onClick={signOut}>
                {t.signOut}
              </button>

              {localImportCount > 0 ? (
                <div className="local-import-box">
                  <p>
                    {t.localPlantsAvailable.replace(
                      '{count}',
                      String(localImportCount),
                    )}
                  </p>
                  <button
                    className="secondary-button"
                    disabled={isImportingLocalPlants}
                    type="button"
                    onClick={importLocalPlants}
                  >
                    {t.importLocalPlants}
                  </button>
                </div>
              ) : null}
            </>
          ) : (
            <>
              <div className="auth-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setAuthMode('sign-up')}
                >
                  {t.authCreateAccount}
                </button>
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setAuthMode('sign-in')}
                >
                  {t.authSignIn}
                </button>
                <button
                  className="ghost-button"
                  type="button"
                  onClick={continueWithoutAccount}
                >
                  {t.continueWithoutAccount}
                </button>
              </div>

              {authMode !== 'closed' ? (
                <form className="auth-form" onSubmit={handleAuthSubmit}>
                  {authMode === 'sign-up' ? (
                    <label>
                      {t.displayName}
                      <input
                        required
                        type="text"
                        value={authForm.displayName}
                        onChange={(event) =>
                          updateAuthFormField('displayName', event.target.value)
                        }
                      />
                    </label>
                  ) : null}

                  <label>
                    {t.authEmail}
                    <input
                      required
                      type="email"
                      value={authForm.email}
                      onChange={(event) =>
                        updateAuthFormField('email', event.target.value)
                      }
                    />
                  </label>

                  <label>
                    {t.authPassword}
                    <input
                      required
                      minLength={6}
                      type="password"
                      value={authForm.password}
                      onChange={(event) =>
                        updateAuthFormField('password', event.target.value)
                      }
                    />
                  </label>

                  <button disabled={isAuthLoading} type="submit">
                    {authMode === 'sign-up'
                      ? t.authSubmitCreate
                      : t.authSubmitLogin}
                  </button>
                </form>
              ) : (
                <p className="auth-note">{t.authLocalMode}</p>
              )}
            </>
          )}

          {authMessage ? <p className="auth-message">{authMessage}</p> : null}
          </section>

          <section className="drawer-language" aria-label={t.languageLabel}>
            <span>{t.languageLabel}</span>
            <div>
              <button
                className={
                  language === 'pt' ? 'language-option active' : 'language-option'
                }
                type="button"
                onClick={() => setLanguage('pt')}
              >
                {t.portuguese}
              </button>
              <button
                className={
                  language === 'en' ? 'language-option active' : 'language-option'
                }
                type="button"
                onClick={() => setLanguage('en')}
              >
                {t.english}
              </button>
            </div>
          </section>
        </aside>
      </div>

      <section className="agenda-grid">
        <section className="agenda-panel">
          <div className="section-heading">
            <p className="section-kicker">{t.agendaKicker}</p>
            <h2>{t.todayTitle}</h2>
          </div>

          {todayTasks.length === 0 ? (
            <div className="empty-state">
              <p>{t.noUrgentTitle}</p>
              <span>{t.noUrgentBody}</span>
            </div>
          ) : (
            <div className="task-list">
              {todayTasks.map((task) => {
                const taskPhotoUrl =
                  task.plantPhotoDataUrl ??
                  (task.plantPhotoId ? photoById[task.plantPhotoId] : '')

                return (
                  <article className="task-card" key={task.id}>
                    <PlantPhoto
                      alt={task.plantName}
                      className="task-photo"
                      genericLabel={t.genericPlant}
                      photoUrl={taskPhotoUrl}
                    />

                    <div className="task-main">
                      <p className="task-name">{task.plantName}</p>
                      <div className="task-meta">
                        <span>{taskTypeLabel(task.type)}</span>
                        <span
                          className={`status ${statusToClassName(task.status)}`}
                        >
                          {taskStatusLabel(task.status)}
                        </span>
                      </div>
                    </div>

                    <button
                      className="secondary-button"
                      type="button"
                      onClick={() => completeTask(task)}
                    >
                      {taskButtonLabel(task.type)}
                    </button>
                  </article>
                )
              })}
            </div>
          )}
        </section>

        <section className="agenda-panel">
          <div className="section-heading">
            <p className="section-kicker">{t.planningKicker}</p>
            <h2>{t.nextSevenDaysTitle}</h2>
          </div>

          {nextSevenDayTaskGroups.length === 0 ? (
            <div className="empty-state">
              <p>{t.noUpcomingTitle}</p>
              <span>{t.noUpcomingBody}</span>
            </div>
          ) : (
            <div className="agenda-days">
              {nextSevenDayTaskGroups.map((group) => (
                <section className="agenda-day" key={group.date}>
                  <h3>{formatDate(group.date, language)}</h3>
                  <div className="future-task-list">
                    {group.tasks.map((task) => {
                      const taskPhotoUrl =
                        task.plantPhotoDataUrl ??
                        (task.plantPhotoId ? photoById[task.plantPhotoId] : '')

                      return (
                        <article className="future-task" key={task.id}>
                          <PlantPhoto
                            alt={task.plantName}
                            className="task-photo"
                            genericLabel={t.genericPlant}
                            photoUrl={taskPhotoUrl}
                          />

                          <div className="future-task-copy">
                            <p className="task-name">{task.plantName}</p>
                            <div className="task-meta">
                              <span>{taskTypeLabel(task.type)}</span>
                              <span>{formatDate(task.dueDate, language)}</span>
                              <span
                                className={`status ${statusToClassName(
                                  task.status,
                                )}`}
                              >
                                {taskStatusLabel(task.status)}
                              </span>
                            </div>
                          </div>
                        </article>
                      )
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      </section>

      <section className="map-panel" id="world-map-section">
        <div className="map-header">
          <div className="section-heading">
            <p className="section-kicker">{t.nativeOriginKicker}</p>
            <h2>{t.worldMapTitle}</h2>
          </div>

          <button
            className="secondary-button"
            disabled={mappedPlants.length === 0 || isWeatherLoading}
            type="button"
            onClick={updateWeather}
          >
            {isWeatherLoading ? t.updatingWeather : t.updateWeather}
          </button>
        </div>

        <p className="map-disclaimer">{t.mapDisclaimer}</p>

        {latestWeatherFetchedAt ? (
          <p className="weather-updated-at">
            {t.weatherUpdatedAt.replace(
              '{date}',
              formatDateTime(latestWeatherFetchedAt, language),
            )}
          </p>
        ) : null}

        {isPickingMapLocation ? (
          <p className="map-pick-banner">{t.mapPickActive}</p>
        ) : null}

        {!shouldShowMap ? (
          <div className="empty-state">
            <p>{t.noMapTitle}</p>
            <span>{t.noMapBody}</span>
          </div>
        ) : (
          <div
            className={
              isPickingMapLocation ? 'map-shell map-shell-picking' : 'map-shell'
            }
          >
            <MapContainer
              center={mapCenter}
              className={
                isPickingMapLocation ? 'world-map world-map-picking' : 'world-map'
              }
              key={mappedPlants
                .map(
                  (plant) =>
                    `${plant.id}-${plant.nativeLatitude}-${plant.nativeLongitude}`,
                )
                .join('|')}
              scrollWheelZoom={false}
              zoom={2}
            >
              <TileLayer
                attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />

              <MapClickPicker
                isActive={isPickingMapLocation}
                onPick={handleMapLocationPick}
              />

              {mappedPlants.map((plant) => {
                const weatherContext = weatherByPlantId[plant.id]
                const wateringStatus = getWateringStatus(plant)
                const isRaining = Boolean(
                  weatherContext?.isRaining && !weatherContext.error,
                )
                const needsWater = wateringStatus !== 'ok'
                const photoUrl =
                  plant.photoDataUrl ??
                  (plant.photoId ? photoById[plant.photoId] : '')

                return (
                  <Marker
                    icon={createPlantMapIcon(isRaining, needsWater)}
                    key={plant.id}
                    position={[plant.nativeLatitude, plant.nativeLongitude]}
                  >
                    <Tooltip direction="top" offset={[0, -32]} opacity={0.95}>
                      {plant.name}
                    </Tooltip>
                    <Popup autoPan={false}>
                      <div className="map-popup">
                        <PlantPhoto
                          alt={plant.name}
                          className="map-popup-photo"
                          genericLabel={t.genericPlant}
                          photoUrl={photoUrl}
                        />

                        <div className="map-popup-copy">
                          <strong>{plant.name}</strong>
                          {plant.scientificName ? (
                            <span>{plant.scientificName}</span>
                          ) : null}
                          {plant.nativeRegionName ? (
                            <span>{plant.nativeRegionName}</span>
                          ) : null}
                          {plant.nativeCountry ? (
                            <span>{plant.nativeCountry}</span>
                          ) : null}
                        </div>

                        <div className="weather-context">
                          <strong>{weatherStatusLabel(weatherContext)}</strong>
                          <span>{wateringContextLabel(wateringStatus)}</span>
                          {weatherContext?.error ? (
                            <span>{weatherContext.error}</span>
                          ) : weatherContext ? (
                            <>
                              <span>
                                {t.temperature}:{' '}
                                {formatWeatherValue(
                                  weatherContext.temperature,
                                  '°C',
                                  t.climateUnavailable,
                                )}
                              </span>
                              <span>
                                {t.precipitation}:{' '}
                                {formatWeatherValue(
                                  weatherContext.precipitation,
                                  'mm',
                                  t.climateUnavailable,
                                )}
                              </span>
                              <span>
                                {t.checkedAt}:{' '}
                                {formatDateTime(
                                  weatherContext.fetchedAt,
                                  language,
                                )}
                              </span>
                            </>
                          ) : null}
                        </div>

                        <em>{t.approximateLocation}</em>
                        <p>{t.mapDisclaimer}</p>
                      </div>
                    </Popup>
                  </Marker>
                )
              })}
            </MapContainer>
          </div>
        )}
      </section>

      <section className="workspace">
        <form className="plant-form" id="plant-form" onSubmit={handleSubmit}>
          <div className="section-heading">
            <p className="section-kicker">{t.registrationKicker}</p>
            <h2>{editingPlantId ? t.editPlant : t.addPlant}</h2>
          </div>

          <label>
            {t.plantName}
            <input
              required
              type="text"
              value={form.name}
              onChange={(event) => updateFormField('name', event.target.value)}
              placeholder={t.plantNamePlaceholder}
            />
          </label>

          <section className="online-search-box">
            <div className="online-search-copy">
              <p className="section-kicker">{t.onlineSearchKicker}</p>
              <p>{t.onlineSearchDescription}</p>
            </div>

            <button
              className="online-search-button"
              disabled={isPlantSearchLoading}
              type="button"
              onClick={handlePlantSearch}
            >
              {isPlantSearchLoading ? t.searchingData : t.searchButton}
            </button>

            <p className="online-search-note">{t.onlineSearchNote}</p>

            {plantSearchResult ? (
              <div className="online-search-result">
                <p className="result-title">{t.dataFound}</p>

                <div>
                  <span>{t.source}</span>
                  <strong>
                    {plantSearchResult.sourceType === 'base local'
                      ? t.sourceLocal
                      : t.sourceGbif}
                  </strong>
                </div>

                <div>
                  <span>{t.confidence}</span>
                  <strong>
                    {confidenceLabel(plantSearchResult.confidence, language)}
                  </strong>
                </div>

                {plantSearchResult.scientificName ? (
                  <div>
                    <span>{t.scientificName}</span>
                    <strong>{plantSearchResult.scientificName}</strong>
                  </div>
                ) : null}

                {plantSearchResult.commonName ? (
                  <div>
                    <span>{t.commonName}</span>
                    <strong>{plantSearchResult.commonName}</strong>
                  </div>
                ) : null}

                {plantSearchResult.nativeRegionName ||
                plantSearchResult.nativeCountry ? (
                  <div>
                    <span>{t.estimatedRegionCountry}</span>
                    <strong>
                      {[
                        plantSearchResult.nativeRegionName,
                        plantSearchResult.nativeCountry,
                      ]
                        .filter(Boolean)
                        .join(' - ')}
                    </strong>
                  </div>
                ) : null}

                {plantSearchResult.nativeLatitude !== undefined &&
                plantSearchResult.nativeLongitude !== undefined ? (
                  <div>
                    <span>{t.estimatedCoordinates}</span>
                    <strong>
                      {plantSearchResult.nativeLatitude},{' '}
                      {plantSearchResult.nativeLongitude}
                    </strong>
                  </div>
                ) : null}

                {plantSearchResult.careNotes ? (
                  <div>
                    <span>{t.careNote}</span>
                    <strong>{plantSearchResult.careNotes}</strong>
                  </div>
                ) : null}

                <div>
                  <span>{t.note}</span>
                  <strong>{plantSearchResult.note}</strong>
                </div>

                <p>{t.reviewBeforeSaving}</p>
              </div>
            ) : null}

            {plantSearchMessage ? (
              <p className="online-search-message">{plantSearchMessage}</p>
            ) : null}
          </section>

          <section className="photo-field">
            <PlantPhoto
              alt={form.name || t.photoPreview}
              className="form-photo-preview"
              genericLabel={t.genericPlant}
              photoUrl={formPhotoPreview}
            />

            <div className="photo-controls">
              <label className="photo-upload-button">
                {t.addPhoto}
                <input
                  accept="image/*"
                  type="file"
                  onChange={handlePhotoChange}
                />
              </label>

              {formPhotoPreview ? (
                <button
                  className="ghost-button"
                  type="button"
                  onClick={removeFormPhoto}
                >
                  {t.removePhoto}
                </button>
              ) : null}
            </div>

            {photoMessage ? <p className="form-hint">{photoMessage}</p> : null}
          </section>

          <label>
            {t.scientificNameOptional}
            <input
              type="text"
              value={form.scientificName}
              onChange={(event) =>
                updateFormField('scientificName', event.target.value)
              }
              placeholder="Ex: Epipremnum aureum"
            />
          </label>

          <label>
            {t.locationInHome}
            <input
              required
              type="text"
              value={form.locationInHome}
              onChange={(event) =>
                updateFormField('locationInHome', event.target.value)
              }
              placeholder={t.locationPlaceholder}
            />
          </label>

          <div className="form-row">
            <label>
              {t.wateringInterval}
              <input
                required
                min="1"
                type="number"
                value={form.wateringIntervalDays}
                onChange={(event) =>
                  updateFormField('wateringIntervalDays', event.target.value)
                }
              />
            </label>

            <label>
              {t.lastWatered}
              <input
                required
                type="date"
                value={form.lastWateredAt}
                onChange={(event) =>
                  updateFormField('lastWateredAt', event.target.value)
                }
              />
            </label>
          </div>

          <label>
            {t.fertilizingIntervalOptional}
            <input
              min="1"
              type="number"
              value={form.fertilizingIntervalDays}
              onChange={(event) =>
                updateFormField('fertilizingIntervalDays', event.target.value)
              }
              placeholder="Ex: 30"
            />
          </label>

          <section className="form-section">
            <div className="section-heading">
              <p className="section-kicker">{t.nativeOriginKicker}</p>
              <h3>{t.nativeOriginTitle}</h3>
            </div>

            <p className="form-help">{t.nativeOriginInstructions}</p>

            <label>
              {t.nativeRegion}
              <input
                type="text"
                value={form.nativeRegionName}
                onChange={(event) =>
                  updateFormField('nativeRegionName', event.target.value)
                }
                placeholder={t.nativeRegionPlaceholder}
              />
            </label>

            <label>
              {t.nativeCountry}
              <input
                list="native-country-options"
                type="text"
                value={form.nativeCountry}
                onChange={(event) => updateNativeCountry(event.target.value)}
                placeholder={t.nativeCountryPlaceholder}
              />
              <datalist id="native-country-options">
                {countryNameOptions.map((countryName) => (
                  <option key={countryName} value={countryName} />
                ))}
              </datalist>
            </label>

            <div className="country-coordinate-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => applyCountryCoordinates(hasNativeCoordinates)}
              >
                {hasNativeCoordinates
                  ? t.updateCountryCoordinates
                  : t.useCountryCoordinates}
              </button>
              <span>{t.countryCoordinatesHelp}</span>
            </div>

            {countryCoordinateStatus === 'applied' ? (
              <p className="form-hint">{t.countryCoordinatesApplied}</p>
            ) : null}

            {countryCoordinateStatus === 'not-found' ? (
              <p className="form-hint form-hint-warning">{t.countryNotFound}</p>
            ) : null}

            <div className="form-row">
              <label>
                {t.latitude}
                <input
                  max="90"
                  min="-90"
                  step="any"
                  type="number"
                  value={form.nativeLatitude}
                  onChange={(event) =>
                    updateFormField('nativeLatitude', event.target.value)
                  }
                  placeholder="Ex: 17.5"
                />
              </label>

              <label>
                {t.longitude}
                <input
                  max="180"
                  min="-180"
                  step="any"
                  type="number"
                  value={form.nativeLongitude}
                  onChange={(event) =>
                    updateFormField('nativeLongitude', event.target.value)
                  }
                  placeholder="Ex: -92.0"
                />
              </label>
            </div>

            <div className="map-coordinate-actions">
              <button
                className={isPickingMapLocation ? 'ghost-button' : 'secondary-button'}
                type="button"
                onClick={
                  isPickingMapLocation
                    ? () => setIsPickingMapLocation(false)
                    : startMapLocationPick
                }
              >
                {isPickingMapLocation ? t.mapPickStop : t.mapPickButton}
              </button>
              <span>{isPickingMapLocation ? t.mapPickActive : t.mapPickHelp}</span>
            </div>

            {mapPickCompleted ? (
              <p className="form-hint">{t.mapPickDone}</p>
            ) : null}
          </section>

          <label>
            {t.notes}
            <textarea
              value={form.notes}
              onChange={(event) => updateFormField('notes', event.target.value)}
              placeholder={t.notesPlaceholder}
              rows={4}
            />
          </label>

          <div className="form-actions">
            <button disabled={isSavingPlant} type="submit">
              {editingPlantId ? t.saveChanges : t.addPlantButton}
            </button>

            {editingPlantId ? (
              <button
                className="ghost-button"
                type="button"
                onClick={cancelEditing}
              >
                {t.cancelEdit}
              </button>
            ) : null}
          </div>
        </form>

        <section className="plants-panel">
          <div className="section-heading">
            <p className="section-kicker">
              {t.plantCount.replace('{count}', String(totalPlants))}
            </p>
            <h2>{t.myPlants}</h2>
          </div>

          {plants.length === 0 ? (
            <div className="empty-state">
              <p>{t.noPlantsTitle}</p>
              <span>{t.noPlantsBody}</span>
            </div>
          ) : (
            <div className="plant-list">
              {plants.map((plant) => {
                const nextWateringDate = getWateringDueDate(plant)
                const status = getWateringStatus(plant)
                const photoUrl =
                  plant.photoDataUrl ??
                  (plant.photoId ? photoById[plant.photoId] : '')
                const isCurrentEditingPlant = editingPlantId === plant.id

                return (
                  <article
                    className={
                      isCurrentEditingPlant
                        ? 'plant-card plant-card-editing'
                        : 'plant-card'
                    }
                    key={plant.id}
                  >
                    <div className="plant-card-main">
                      <PlantPhoto
                        alt={plant.name}
                        className="plant-card-photo"
                        genericLabel={t.genericPlant}
                        photoUrl={photoUrl}
                      />

                      <div className="plant-card-content">
                        <div className="plant-card-header">
                          <div>
                            <h3>{plant.name}</h3>
                            {plant.scientificName ? (
                              <p className="scientific-name">
                                {plant.scientificName}
                              </p>
                            ) : null}
                          </div>
                          <span className={`status ${statusToClassName(status)}`}>
                            {wateringStatusLabel(status)}
                          </span>
                        </div>

                        <dl className="plant-details">
                          <div>
                            <dt>{t.location}</dt>
                            <dd>{plant.locationInHome}</dd>
                          </div>
                          <div>
                            <dt>{t.lastWatering}</dt>
                            <dd>{formatDate(plant.lastWateredAt, language)}</dd>
                          </div>
                          <div>
                            <dt>{t.nextWatering}</dt>
                            <dd>{formatDate(nextWateringDate, language)}</dd>
                          </div>
                        </dl>

                        {plant.notes ? (
                          <p className="notes">{plant.notes}</p>
                        ) : null}
                      </div>
                    </div>

                    <div className="plant-card-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => void markAsWateredToday(plant.id)}
                      >
                        {t.wateredTodayButton}
                      </button>

                      <button
                        aria-label={t.editPlantButtonLabel}
                        className="icon-button edit-button"
                        title={t.editPlantButtonLabel}
                        type="button"
                        onClick={() => startEditingPlant(plant)}
                      >
                        ✎
                      </button>
                    </div>

                    {isCurrentEditingPlant ? (
                      <div className="edit-context-panel">
                        <span>{t.editModeActive}</span>
                        <button
                          className="danger-button"
                          type="button"
                          onClick={() => removePlant(plant.id)}
                        >
                          {t.removeThisPlant}
                        </button>
                      </div>
                    ) : null}
                  </article>
                )
              })}
            </div>
          )}
        </section>
      </section>
    </main>
  )
}

export default App
