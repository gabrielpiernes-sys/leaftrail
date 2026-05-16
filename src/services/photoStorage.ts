const PHOTO_DATABASE_NAME = 'leaftrail-photos'
const PHOTO_DATABASE_VERSION = 1
const PHOTO_STORE_NAME = 'plantPhotos'

type StoredPlantPhoto = {
  id: string
  dataUrl: string
  createdAt: string
}

const createPhotoId = () => {
  if ('randomUUID' in crypto) {
    return crypto.randomUUID()
  }

  return `photo-${Date.now()}`
}

const openPhotoDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(PHOTO_DATABASE_NAME, PHOTO_DATABASE_VERSION)

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(PHOTO_STORE_NAME)) {
        database.createObjectStore(PHOTO_STORE_NAME, { keyPath: 'id' })
      }
    }

    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })

const runPhotoTransaction = async <Result>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<Result>,
) => {
  const database = await openPhotoDatabase()

  return new Promise<Result>((resolve, reject) => {
    const transaction = database.transaction(PHOTO_STORE_NAME, mode)
    const store = transaction.objectStore(PHOTO_STORE_NAME)
    const request = action(store)

    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
    transaction.oncomplete = () => database.close()
    transaction.onerror = () => {
      database.close()
      reject(transaction.error)
    }
  })
}

export const savePlantPhoto = async (dataUrl: string) => {
  const photo: StoredPlantPhoto = {
    id: createPhotoId(),
    dataUrl,
    createdAt: new Date().toISOString(),
  }

  await runPhotoTransaction('readwrite', (store) => store.put(photo))

  return photo.id
}

export const getPlantPhoto = async (photoId: string) => {
  const photo = await runPhotoTransaction<StoredPlantPhoto | undefined>(
    'readonly',
    (store) => store.get(photoId),
  )

  return photo?.dataUrl
}

export const deletePlantPhoto = async (photoId: string) => {
  await runPhotoTransaction('readwrite', (store) => store.delete(photoId))
}
