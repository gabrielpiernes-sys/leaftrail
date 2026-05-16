import { supabase } from './supabaseClient'
import type { Plant } from '../types/plant'

export const LOCAL_PLANTS_STORAGE_KEY = 'plant-tracker:plants'

type PlantRow = {
  id: string
  user_id: string
  name: string
  scientific_name: string | null
  location_in_home: string | null
  watering_interval_days: number | null
  last_watered_at: string | null
  fertilizing_interval_days: number | null
  last_fertilized_at: string | null
  notes: string | null
  native_region_name: string | null
  native_country: string | null
  native_latitude: number | null
  native_longitude: number | null
  photo_data_url: string | null
}

const rowToPlant = (row: PlantRow): Plant => ({
  id: row.id,
  name: row.name,
  scientificName: row.scientific_name ?? undefined,
  locationInHome: row.location_in_home ?? '',
  wateringIntervalDays: row.watering_interval_days ?? 7,
  lastWateredAt: row.last_watered_at ?? new Date().toISOString().slice(0, 10),
  fertilizingIntervalDays: row.fertilizing_interval_days ?? undefined,
  lastFertilizedAt: row.last_fertilized_at ?? undefined,
  notes: row.notes ?? undefined,
  nativeRegionName: row.native_region_name ?? undefined,
  nativeCountry: row.native_country ?? undefined,
  nativeLatitude: row.native_latitude ?? undefined,
  nativeLongitude: row.native_longitude ?? undefined,
  photoDataUrl: row.photo_data_url ?? undefined,
})

const plantToRow = (plant: Plant, userId: string) => ({
  id: plant.id,
  user_id: userId,
  name: plant.name,
  scientific_name: plant.scientificName ?? null,
  location_in_home: plant.locationInHome,
  watering_interval_days: plant.wateringIntervalDays,
  last_watered_at: plant.lastWateredAt,
  fertilizing_interval_days: plant.fertilizingIntervalDays ?? null,
  last_fertilized_at: plant.lastFertilizedAt ?? null,
  notes: plant.notes ?? null,
  native_region_name: plant.nativeRegionName ?? null,
  native_country: plant.nativeCountry ?? null,
  native_latitude: plant.nativeLatitude ?? null,
  native_longitude: plant.nativeLongitude ?? null,
  photo_data_url: plant.photoDataUrl ?? null,
})

export const readLocalPlants = (): Plant[] => {
  const savedPlants = localStorage.getItem(LOCAL_PLANTS_STORAGE_KEY)

  if (!savedPlants) {
    return []
  }

  try {
    const parsedPlants = JSON.parse(savedPlants)
    return Array.isArray(parsedPlants) ? parsedPlants : []
  } catch {
    return []
  }
}

export const writeLocalPlants = (plants: Plant[]) => {
  localStorage.setItem(LOCAL_PLANTS_STORAGE_KEY, JSON.stringify(plants))
}

export const clearLocalPlants = () => {
  localStorage.removeItem(LOCAL_PLANTS_STORAGE_KEY)
}

export const loadPlants = async (userId?: string): Promise<Plant[]> => {
  if (!userId || !supabase) {
    return readLocalPlants()
  }

  const { data, error } = await supabase
    .from('plants')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) {
    throw error
  }

  return (data ?? []).map((row) => rowToPlant(row as PlantRow))
}

export const createPlant = async (plant: Plant, userId?: string) => {
  if (!userId || !supabase) {
    const nextPlants = [plant, ...readLocalPlants()]
    writeLocalPlants(nextPlants)
    return plant
  }

  const { data, error } = await supabase
    .from('plants')
    .insert(plantToRow(plant, userId))
    .select()
    .single()

  if (error) {
    throw error
  }

  return rowToPlant(data as PlantRow)
}

export const updatePlant = async (plant: Plant, userId?: string) => {
  if (!userId || !supabase) {
    const nextPlants = readLocalPlants().map((savedPlant) =>
      savedPlant.id === plant.id ? plant : savedPlant,
    )
    writeLocalPlants(nextPlants)
    return plant
  }

  const { data, error } = await supabase
    .from('plants')
    .update(plantToRow(plant, userId))
    .eq('id', plant.id)
    .eq('user_id', userId)
    .select()
    .single()

  if (error) {
    throw error
  }

  return rowToPlant(data as PlantRow)
}

export const deletePlant = async (plantId: string, userId?: string) => {
  if (!userId || !supabase) {
    writeLocalPlants(readLocalPlants().filter((plant) => plant.id !== plantId))
    return
  }

  const { error } = await supabase
    .from('plants')
    .delete()
    .eq('id', plantId)
    .eq('user_id', userId)

  if (error) {
    throw error
  }
}

export const importPlantsToAccount = async (
  plants: Plant[],
  userId: string,
) => {
  if (!supabase || plants.length === 0) {
    return []
  }

  const rows = plants.map((plant) => plantToRow(plant, userId))
  const { data, error } = await supabase
    .from('plants')
    .upsert(rows, { onConflict: 'id' })
    .select()

  if (error) {
    throw error
  }

  return (data ?? []).map((row) => rowToPlant(row as PlantRow))
}
