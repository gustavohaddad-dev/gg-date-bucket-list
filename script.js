import { db, auth, provider, driveProvider, GoogleAuthProvider, reauthenticateWithPopup, signOut, collection, doc, setDoc, getDoc, getDocs, deleteDoc, onSnapshot, query as fsQuery, where, writeBatch, signInWithPopup, onAuthStateChanged } from './firebase.js'

//Formatacao
const whoButtons = document.querySelectorAll('.who button')
const form = document.querySelector('#gate form')
const dateInput = document.querySelector('#first-kiss')
const gateMsg = document.querySelector('#gate-msg')
const gate = document.querySelector('#gate')
const meName = document.querySelector('#me-name')
const app = document.querySelector('#app')
const sidebar = document.querySelector('#sidebar')


//Gate/login part
const EMAILS = {
    'gustavohaddad4@gmail.com': 'Gustavo',
    'giuliastuani@gmail.com': 'Giulia',
}
let selected = null
whoButtons.forEach(button => {
    button.addEventListener('click', () => {
        whoButtons.forEach(b => b.classList.remove('selected'))
        button.classList.add('selected')
        selected = button.dataset.name
        gateMsg.textContent = ''
    })
})
const googleBtn = document.querySelector('#google-btn')
const gateFields = document.querySelector('#gate-fields')

async function checkKey(value) {
    const lockRef = doc(db, 'config', 'lock')
    const lock = await getDoc(lockRef)
    if (!lock.exists()) {
        await setDoc(lockRef, { key: value })
        return true
    }
    return value === lock.data().key
}

function enter() {
    meName.textContent = selected
    gate.hidden = true
    app.hidden = false
    sidebar.hidden = false
    listen()
}

onAuthStateChanged(auth, async (user) => {
    googleBtn.hidden = !!user
    gateFields.hidden = !user
    if (!user) return

    const known = EMAILS[user.email]
    document.querySelector('.who').hidden = !!known
    selected = known || localStorage.getItem('gg-me')

    const saved = localStorage.getItem('gg-key')
    if (!saved || !selected) return
    try {
        if (await checkKey(saved)) {
            enter()
        } else {
            localStorage.removeItem('gg-key')
        }
    } catch (error) {
        gateMsg.textContent = 'This Google account has no access to our list.'
    }
})

googleBtn.addEventListener('click', () => {
    gateMsg.textContent = ''
    signInWithPopup(auth, provider).catch((error) => {
        gateMsg.textContent = 'Could not sign in (' + error.code + ')'
    })
})

form.addEventListener('submit', async (event) => {
    event.preventDefault()

    if (!selected) {
        gateMsg.textContent = 'Tell me who you are first!'
        return
    }
    if (!dateInput.value) {
        gateMsg.textContent = 'The date, please.'
        return
    }

    try {
        if (!await checkKey(dateInput.value)) {
            gateMsg.textContent = 'Hm... So someone forgot our day... Interesting...'
            return
        }
    } catch (error) {
        gateMsg.textContent = 'This Google account has no access to our list.'
        return
    }

    localStorage.setItem('gg-key', dateInput.value)
    localStorage.setItem('gg-me', selected)
    enter()
})

//Filter/search
let active = ['all']
let query = ''

function visible(d) {
    const okFilter = active.includes('all') || d.filters.some(f => active.includes(f))
    const text = (d.name + ' ' + d.info).toLowerCase()
    const okSearch = text.includes(query.toLowerCase())
    return okFilter && okSearch
}


//App part
const filters = {
    home: { name: 'Home',   color: '#c18d15' },
    outside: { name: 'Outdoor', color: '#37a013' },
    indoor: {name: 'Indoor', color: '#160078'},
    overnight: { name: 'Overnight', color: '#4c1f4f' },
    amusement: {name: 'Amusement', color: '#f073ee'},
    daytrip: { name: 'Day trip',  color: '#2ca0d5' },
    trip: {name: 'Trip', color: '#e4e831'},
    special: { name: 'Special',   color: '#d90f0f' },
}

const filterBar = document.querySelector('#filter-bar')
function renderFilters() {
    const all = `<button type="button" class="chip ${active.includes('all') ? 'on' : ''}" data-k="all">All</button>`
    filterBar.innerHTML = all + Object.keys(filters).map(k =>
        `<button type="button" class="chip ${active.includes(k) ? 'on' : ''}" data-k="${k}">
            <i style="background:${filters[k].color}"></i>${filters[k].name}
        </button>`
    ).join('')
}
renderFilters()

filterBar.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip')
    if (!chip) return
    const k = chip.dataset.k

    if (k === 'all') {
        active = ['all']
    } else {
        active = active.filter(x => x !== 'all')
        if (active.includes(k)) {
            active = active.filter(x => x !== k)
        } else {
            active.push(k)
        }
        if (!active.length) active = ['all']
    }
    renderFilters()
    render()
})

document.querySelector('#search').addEventListener('input', (event) => {
    query = event.target.value
    render()
})

let dates = []

//Database
let rawDates = []
let photoDocs = []
let listening = false

function merge() {
    dates = rawDates.map(d => {
        const mine = photoDocs.filter(p => p.dateId === d.id).sort((a, b) => a.order - b.order)
        const img = mine.find(p => p.kind === 'img')
        return { ...d, img: img ? img.data : null, photos: mine.filter(p => p.kind === 'done').map(p => p.data) }
    })
    render()
}

function listen() {
    if (listening) return
    listening = true
    onSnapshot(collection(db, 'dates'), (snap) => {
        rawDates = snap.docs.map(s => s.data()).sort((a, b) => a.id - b.id)
        merge()
        if (!calModal.hidden) renderCal()
    })
    onSnapshot(collection(db, 'photos'), (snap) => {
        photoDocs = snap.docs.map(s => s.data())
        merge()
        checkReminder()
        if (!calModal.hidden) renderCal()
    })
}

function saveDate(d) {
    const { img, photos, ...data } = d
    return setDoc(doc(db, 'dates', String(d.id)), data)
}

async function setPhotos(dateId, kind, list) {
    const old = await getDocs(fsQuery(collection(db, 'photos'), where('dateId', '==', dateId), where('kind', '==', kind)))
    const batch = writeBatch(db)
    old.forEach(s => batch.delete(s.ref))
    list.forEach((data, i) => batch.set(doc(collection(db, 'photos')), { dateId, kind, order: i, data }))
    await batch.commit()
}

//So uma segurancinha c texto
function esc(text) {
    return String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
}

function card(d) {
    const pills = d.filters.map(f =>
        `<span class="pill"><i style="background:${filters[f].color}"></i>${filters[f].name}</span>`
    ).join('')
    const pic = (d.done && d.photos && d.photos[0]) || d.img

    return `<div class="ticket">
                <div class="stub">
                    <button class="check" data-id="${d.id}">${d.done ? '✓' : ''}</button>
                </div>
                <div class="body">
                    <h3>${esc(d.name)}</h3>
                    <p>${esc(d.info)}</p>
                    ${d.done ? `<div class="donel"><span class="hearts">${'♥'.repeat(d.rating)}</span><span class="when">${fmt(d.doneDate)}</span>${d.doneBy ? `<span class="doneby">✓ ${esc(d.doneBy)}</span>` : ''}</div>` : (d.plannedDate ? `<div class="donel">🗓 Planned for ${fmt(d.plannedDate)}</div>` : '')}
                    <div class="meta">
                        <div class="pills">${pills}</div>
                        <div class="acts">
                            <span class="by">${esc(d.by)}</span>
                            ${d.done ? `<button class="ghost more" data-id="${d.id}">See more</button>` : `<button class="ghost edit" data-id="${d.id}">Edit</button>`}
                        </div>
                    </div>
                </div>
                ${pic ? `<button class="thumb" data-id="${d.id}"><img src="${esc(pic)}" alt=""></button>` : ''}
            </div>`
}

function render() {
    const todo = dates.filter(d => !d.done && visible(d))
    const done = dates.filter(d => d.done && visible(d))

    const totalTodo = dates.filter(d => !d.done).length
    const totalDone = dates.filter(d => d.done).length
    document.querySelector('#stats').textContent = `${totalTodo} to go • ${totalDone} done`

    const next = dates.filter(d => !d.done && d.plannedDate && d.plannedDate >= today()).sort((a, b) => a.plannedDate.localeCompare(b.plannedDate))[0]
    const nextUp = document.querySelector('#next-up')
    nextUp.hidden = !next
    if (next) {
        const days = Math.round((dayFrom(next.plannedDate) - dayFrom(today())) / 86400000)
        const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`
        nextUp.textContent = `🗓 Next date: ${next.name} • ${when}`
        nextUp.dataset.k = next.plannedDate
    }

    document.querySelector('.todo-list').innerHTML = todo.length
    ? todo.map(card).join('')
    : `<div class="empty">${totalTodo ? 'Nothing matches that search or filter.' : 'No date ideas yet. Let\'s add one boo!'}</div>`

    document.querySelector('.done-list').innerHTML = done.length
    ? done.map(card).join('')
    : `<div class="empty">${totalDone ? 'Nothing matches that search or filter.' : 'Once we tick a date, it will appear here!'}</div>`

    document.querySelectorAll('.check').forEach(btn => {
        btn.addEventListener('click', () => {
            const date = dates.find(d => d.id === Number(btn.dataset.id))
            if (date.done) {
                openMore(date)
            } else {
                openDone(date)
            }
        })
    })

    document.querySelectorAll('.more').forEach(btn => {
        btn.addEventListener('click', () => {
            openMore(dates.find(d => d.id === Number(btn.dataset.id)))
        })
    })

    document.querySelectorAll('.edit').forEach(btn => {
        btn.addEventListener('click', () => {
            openAdd(dates.find(d => d.id === Number(btn.dataset.id)))
        })
    })

    document.querySelectorAll('.thumb').forEach(btn => {
        btn.addEventListener('click', () => {
            openPhoto(btn.querySelector('img').src)
        })
    })
}
render()

//Images
function shrink(file) {
    return new Promise(resolve => {
        const img = new Image()
        img.onload = () => {
            const max = 1000
            const scale = Math.min(1, max / Math.max(img.width, img.height))
            const canvas = document.createElement('canvas')
            canvas.width = img.width * scale
            canvas.height = img.height * scale
            canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
            resolve(canvas.toDataURL('image/jpeg', 0.7))
        }
        img.onerror = () => resolve(null)
        img.src = URL.createObjectURL(file)
    })
}

function picBox(box, list, max, label, search) {
    function draw() {
        box.innerHTML = list.map((src, i) =>
            `<div class="pic"><img src="${esc(src)}" alt=""><button type="button" data-rm="${i}">✕</button></div>`
        ).join('') + (list.length < max
            ? `<label class="addpic">+ ${label}<input type="file" accept="image/*" ${max > 1 ? 'multiple' : ''}></label>`
              + (search ? `<button type="button" class="addpic findpic" data-find>${LOUPE}<span>Search</span></button>` : '')
            : '')
    }
    box.onchange = async (event) => {
        for (const file of [...event.target.files].slice(0, max - list.length)) {
            const pic = await shrink(file)
            if (pic) list.push(pic)
        }
        draw()
    }
    box.onclick = (event) => {
        const b = event.target.closest('[data-rm]')
        if (b) {
            list.splice(Number(b.dataset.rm), 1)
            draw()
        }
        if (event.target.closest('[data-find]')) {
            if (searchPanel.hidden) openSearch()
            else closeSearch()
        }
    }
    draw()
}

//Image search
const LOUPE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg>'
const searchPanel = document.querySelector('#img-search')
const searchInput = document.querySelector('#isearch-input')
const searchStatus = document.querySelector('#isearch-status')
const searchGrid = document.querySelector('#isearch-grid')
const searchMore = document.querySelector('#isearch-more')
let found = []
let searchTerm = ''
let searchPage = 1

function openSearch() {
    searchPanel.hidden = false
    if (!searchInput.value && newDateName.value.trim()) {
        searchInput.value = newDateName.value.trim()
        searchImages(false)
    }
    searchInput.focus()
}

function closeSearch() {
    searchPanel.hidden = true
}

function resetSearch() {
    closeSearch()
    searchInput.value = ''
    searchGrid.innerHTML = ''
    searchStatus.textContent = ''
    searchMore.hidden = true
    found = []
}

async function searchImages(more) {
    if (more) {
        searchPage++
    } else {
        searchTerm = searchInput.value.trim()
        if (!searchTerm) return
        searchPage = 1
        found = []
        searchGrid.innerHTML = '<i class="isk"></i>'.repeat(9)
        searchStatus.textContent = 'Searching...'
    }
    searchMore.hidden = true

    try {
        const res = await fetch(`https://api.openverse.org/v1/images/?page_size=18&mature=false&page=${searchPage}&q=${encodeURIComponent(searchTerm)}`)
        if (!res.ok) throw new Error('Search error ' + res.status)
        const results = ((await res.json()).results || []).filter(r => r.thumbnail && r.thumbnail.startsWith('https://'))
        const from = found.length
        found = found.concat(results)
        if (!more) searchGrid.innerHTML = ''
        searchGrid.insertAdjacentHTML('beforeend', results.map((r, i) =>
            `<button type="button" class="ires" data-i="${from + i}">
                <img src="${esc(r.thumbnail)}" alt="${esc(r.title)}" loading="lazy">
                <span class="iby">${esc(r.creator || r.source)}</span>
            </button>`
        ).join(''))
        searchStatus.textContent = found.length ? 'Select an image' : 'No images found.'
        searchMore.hidden = results.length < 18 || searchPage >= 5
    } catch (error) {
        if (!more) searchGrid.innerHTML = ''
        searchStatus.textContent = "ERROR! Couldn't search right now."
    }
}

async function useImage(file) {
    const pic = await shrink(file)
    if (!pic) return false
    addPics.length = 0
    addPics.push(pic)
    picBox(document.querySelector('#add-pic'), addPics, 1, 'Add picture', true)
    closeSearch()
    return true
}

document.querySelector('#isearch-go').addEventListener('click', () => searchImages(false))
document.querySelector('#isearch-close').addEventListener('click', closeSearch)
searchMore.addEventListener('click', () => searchImages(true))
searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
        event.preventDefault()
        searchImages(false)
    }
})

searchGrid.addEventListener('click', async (event) => {
    const b = event.target.closest('.ires')
    if (!b) return
    const r = found[Number(b.dataset.i)]
    b.classList.add('busy')
    for (const url of [r.thumbnail, r.url]) {
        try {
            const res = await fetch(url)
            if (!res.ok) continue
            const blob = await res.blob()
            if (blob.type.startsWith('image/') && await useImage(blob)) return
        } catch (error) {}
    }
    b.classList.remove('busy')
    searchStatus.textContent = "ERROR! Couldn't use that image."
})

document.querySelector('#add-form').addEventListener('paste', (event) => {
    const file = [...(event.clipboardData ? event.clipboardData.files : [])].find(f => f.type.startsWith('image/'))
    if (!file) return
    event.preventDefault()
    useImage(file)
})

const lightbox = document.querySelector('#lightbox')
function openPhoto(src) {
    document.querySelector('#lightbox-img').src = src
    lightbox.hidden = false
}
lightbox.addEventListener('click', () => lightbox.hidden = true)

//Add dates function
const addDateForm = document.querySelector('#add-form')
const newDateName = document.querySelector('#newDateName')
const description = document.querySelector('#description')
const addModal = document.querySelector('#add-modal')
const pickBox = document.querySelector('#pick-filters')
const filtersError = document.querySelector('#filters-error')
let picked = []
let addPics = []
let editing = null
const plannedDate = document.querySelector('#planned-date')
const deleteBtn = document.querySelector('#delete-date')
picBox(document.querySelector('#add-pic'), addPics, 1, 'Add picture', true)

function renderPicker() {
    pickBox.innerHTML = Object.keys(filters).map(k =>
        `<button type="button" class="chip ${picked.includes(k) ? 'on' : ''}" data-k="${k}">
            <i style="background:${filters[k].color}"></i>${filters[k].name}
        </button>`
    ).join('')
}
renderPicker()

pickBox.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip')
    if (!chip) return
    const k = chip.dataset.k
    filtersError.textContent = ''

    if (picked.includes(k)) {
        picked = picked.filter(x => x !== k)
    } else if (picked.length >= 3) {
        filtersError.textContent = 'Hey. Max 3 filters!'
        return
    } else {
        picked.push(k)
    }
    renderPicker()
})

addDateForm.addEventListener('submit', (event) => {
    event.preventDefault()

    if (!picked.length) {
        filtersError.textContent = 'Pick at least one filter!'
        return
    }

    if (editing) {
        editing.name = newDateName.value
        editing.info = description.value
        editing.filters = [...picked]
        editing.img = addPics[0] || null
        if (plannedDate.value) editing.plannedDate = plannedDate.value
        else delete editing.plannedDate
        saveDate(editing)
        setPhotos(editing.id, 'img', addPics[0] ? [addPics[0]] : [])
    } else {
        const newDate = { id: Date.now(), name: newDateName.value, info: description.value, by: selected, done: false, filters: [...picked] }
        if (plannedDate.value) newDate.plannedDate = plannedDate.value
        dates.push({ ...newDate, img: addPics[0] || null })
        saveDate(newDate)
        if (addPics[0]) setPhotos(newDate.id, 'img', [addPics[0]])
    }
    editing = null

    render()
    addDateForm.reset()
    picked = []
    renderPicker()
    addPics.length = 0
    picBox(document.querySelector('#add-pic'), addPics, 1, 'Add picture', true)
    addModal.hidden = true
})

function openAdd(date) {
    editing = date || null
    document.querySelector('#add-title').textContent = date ? 'Edit Date' : 'New Date Idea'
    document.querySelector('#add-submit').textContent = date ? 'Save' : 'Add Date'
    deleteBtn.hidden = !date
    deleteBtn.textContent = 'Delete'
    delete deleteBtn.dataset.armed
    newDateName.value = date ? date.name : ''
    description.value = date ? (date.info || '') : ''
    plannedDate.value = date && date.plannedDate ? date.plannedDate : ''
    picked = date ? [...date.filters] : []
    renderPicker()
    filtersError.textContent = ''
    addPics.length = 0
    if (date && date.img) addPics.push(date.img)
    resetSearch()
    picBox(document.querySelector('#add-pic'), addPics, 1, 'Add picture', true)
    addModal.hidden = false
    newDateName.focus()
}

document.querySelector('#open-add').addEventListener('click', () => openAdd(null))

deleteBtn.addEventListener('click', () => {
    if (!deleteBtn.dataset.armed) {
        deleteBtn.dataset.armed = '1'
        deleteBtn.textContent = 'Tap again to delete'
        return
    }
    dates = dates.filter(d => d.id !== editing.id)
    deleteDoc(doc(db, 'dates', String(editing.id)))
    setPhotos(editing.id, 'img', [])
    setPhotos(editing.id, 'done', [])
    editing = null
    addModal.hidden = true
    render()
})

document.querySelector('#cancel-add').addEventListener('click', () => {
    addModal.hidden = true
})

addModal.addEventListener('click', (event) => {
    if(event.target === addModal) addModal.hidden = true
})

//Done part

const doneModal = document.querySelector('#done-modal')
const doneForm = document.querySelector('#done-form')
const rateBox = document.querySelector('#rate')
const rateError = document.querySelector('#rate-error')
const doneDate = document.querySelector('#done-date')
const notes = document.querySelector('#notes')
const myTake = document.querySelector('#my-take')

let current = null
let rating = 0
let donePics = []

function today() {
    const d = new Date()
    const m = String(d.getMonth() + 1).padStart(2, '0')
    const day = String(d.getDate()).padStart(2, '0')
    return `${d.getFullYear()}-${m}-${day}`
}

function dayFrom(s) {
    const [y, m, d] = s.split('-')
    return new Date(y, m - 1, d)
}

function fmt(s) {
    const [y, m, d] = s.split('-')
    return new Date(y, m - 1, d).toLocaleDateString('en-AU', {day: 'numeric',  month: 'short', year: 'numeric'})
}

function renderRate() {
    rateBox.innerHTML = [1, 2, 3, 4, 5].map(n =>
        `<button type="button" class="${n <= rating ? 'on' : ''}" data-n="${n}">♥</button>` 
    ).join('')
}

function openDone(date) {
    current = date
    rating = date.done ? date.rating : 0
    renderRate()
    rateError.textContent = ''
    document.querySelector('#done-title').textContent = date.done ? 'Edit memory' : 'Date completed!'
    document.querySelector('#done-submit').textContent = date.done ? 'Save' : 'Mark as done'
    document.querySelector('#done-name').textContent = date.name
    doneDate.value = date.done ? date.doneDate : today()
    doneDate.max = today()
    notes.value = date.done ? (date.notes || '') : ''
    myTake.value = date.done ? (date[takeKey(selected)] || '') : ''
    donePics.length = 0
    if (date.done && date.photos) donePics.push(...date.photos)
    picBox(document.querySelector('#done-pics'), donePics, 6, 'Add photos')
    doneModal.hidden = false
}

rateBox.addEventListener('click', (event) => {
    const b = event.target.closest('button')
    if (!b) return
    rating = Number(b.dataset.n)
    rateError.textContent = ''
    renderRate()
})

doneForm.addEventListener('submit', (event) => {
    event.preventDefault()
    if (!rating) {
        rateError.textContent = 'Rate the date!!'
        return
    }
    if (!current.done) current.doneBy = selected
    current.done = true
    current.rating = rating
    current.doneDate = doneDate.value
    current.notes = notes.value
    current[takeKey(selected)] = myTake.value.trim()
    current.photos = [...donePics]
    saveDate(current)
    setPhotos(current.id, 'done', [...donePics])
    doneModal.hidden = true
    render()
})

document.querySelector('#cancel-done').addEventListener('click', () => doneModal.hidden = true)
doneModal.addEventListener('click', (event) => {
    if (event.target === doneModal) doneModal.hidden = true
})

//See more
const moreModal = document.querySelector('#more-modal')
let moreCurrent = null

function openMore(date) {
    moreCurrent = date
    document.querySelector('#more-name').textContent = date.name
    document.querySelector('#more-hearts').textContent = '♥'.repeat(date.rating)
    document.querySelector('#more-date').textContent = 'Done ' + fmt(date.doneDate) + (date.doneBy ? ' by ' + date.doneBy : '')
    document.querySelector('#more-notes').textContent = date.notes || ''
    document.querySelector('#more-notes').hidden = !date.notes
    document.querySelector('#more-info').textContent = date.info
    renderTakes(date, false)

    const gal = document.querySelector('#more-gal')
    const photos = date.photos || []
    gal.innerHTML = photos.map(src => `<button type="button"><img src="${esc(src)}" alt=""></button>`).join('')
    gal.hidden = !photos.length
    gal.querySelectorAll('button').forEach(btn => {
        btn.addEventListener('click', () => openPhoto(btn.querySelector('img').src))
    })

    moreModal.hidden = false
}

document.querySelector('#more-close').addEventListener('click', () => moreModal.hidden = true)

document.querySelector('#more-edit').addEventListener('click', () => {
    moreModal.hidden = true
    openDone(moreCurrent)
})
moreModal.addEventListener('click', (event) => {
    if (event.target === moreModal) moreModal.hidden = true
})

document.querySelector('#more-back').addEventListener('click', () => {
    moreCurrent.done = false
    delete moreCurrent.rating
    delete moreCurrent.doneDate
    delete moreCurrent.notes
    delete moreCurrent.noteGus
    delete moreCurrent.noteGiu
    delete moreCurrent.photos
    delete moreCurrent.doneBy
    saveDate(moreCurrent)
    setPhotos(moreCurrent.id, 'done', [])
    moreModal.hidden = true
    render()
})

document.querySelector('#more-delete').addEventListener('click', () => {
    dates = dates.filter(d => d.id !== moreCurrent.id)
    deleteDoc(doc(db, 'dates', String(moreCurrent.id)))
    setPhotos(moreCurrent.id, 'img', [])
    setPhotos(moreCurrent.id, 'done', [])
    moreModal.hidden = true
    render()
})

//Calendar
const calModal = document.querySelector('#cal-modal')
const calGrid = document.querySelector('#cal-grid')
const calDay = document.querySelector('#cal-day')
let calYear = new Date().getFullYear()
let calMonth = new Date().getMonth()
let calSel = null

function dayKey(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function eventsOn(k) {
    return dates.filter(d => (d.done ? d.doneDate : d.plannedDate) === k)
}

function renderCal() {
    const first = new Date(calYear, calMonth, 1)
    document.querySelector('#cal-title').textContent = first.toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
    const start = (first.getDay() + 6) % 7
    const total = new Date(calYear, calMonth + 1, 0).getDate()

    let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="cw">${w}</span>`).join('')
    cells += '<span></span>'.repeat(start)
    for (let n = 1; n <= total; n++) {
        const k = dayKey(new Date(calYear, calMonth, n))
        const marks = eventsOn(k).slice(0, 3).map(d => `<i class="${d.done ? 'done' : 'plan'}"></i>`).join('')
        cells += `<button type="button" class="cd ${k === today() ? 'today' : ''} ${k === calSel ? 'sel' : ''}" data-k="${k}">
            <span>${n}</span><span class="mks">${marks}</span>
        </button>`
    }
    calGrid.innerHTML = cells
    renderDay()
}

function renderDay() {
    if (!calSel) {
        calDay.innerHTML = ''
        return
    }
    const list = eventsOn(calSel)
    const title = dayFrom(calSel).toLocaleDateString('en-AU', { weekday: 'long', day: 'numeric', month: 'long' })
    calDay.innerHTML = `<h3>${title}</h3>` + (list.length ? list.map(d => `
        <div class="cev">
            ${d.done && d.photos && d.photos.length ? `<div class="cev-pics">${d.photos.map(src => `<button type="button" data-photo><img src="${esc(src)}" alt=""></button>`).join('')}</div>` : ''}
            <b>${esc(d.name)}</b>
            <div class="donel">${d.done ? `<span class="hearts">${'♥'.repeat(d.rating)}</span> Done` : '🗓 Planned'}</div>
            <div class="acts">
                ${d.done
                    ? `<button type="button" class="ghost" data-c="more" data-id="${d.id}">See more</button>`
                    : `<button type="button" class="ghost" data-c="ics" data-id="${d.id}">Add to my calendar</button>
                       <button type="button" class="ghost" data-c="edit" data-id="${d.id}">Edit</button>`}
            </div>
        </div>`).join('') : '<p class="hint">Nothing on this day.</p>')
}

function openCal(k) {
    calSel = k || today()
    const d = dayFrom(calSel)
    calYear = d.getFullYear()
    calMonth = d.getMonth()
    renderCal()
    calModal.hidden = false
}

function moveMonth(step) {
    calMonth += step
    if (calMonth < 0) { calMonth = 11; calYear-- }
    if (calMonth > 11) { calMonth = 0; calYear++ }
    renderCal()
}

function downloadIcs(d) {
    const clean = s => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m)
    const day = dayFrom(d.plannedDate)
    day.setDate(day.getDate() + 1)
    const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
    const text = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//GG//Date Bucket List//EN',
        'BEGIN:VEVENT',
        `UID:${d.id}@gg-date-bucket-list`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${d.plannedDate.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${dayKey(day).replace(/-/g, '')}`,
        `SUMMARY:${clean('GG date: ' + d.name)}`,
        `DESCRIPTION:${clean(d.info)}`,
        'BEGIN:VALARM',
        'TRIGGER:-PT15H',
        'ACTION:DISPLAY',
        `DESCRIPTION:${clean('Date tomorrow: ' + d.name)}`,
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR'
    ].join('\r\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }))
    a.download = (d.name.replace(/[^\w\- ]+/g, '').trim() || 'date') + '.ics'
    a.click()
}

document.querySelector('#cal-btn').addEventListener('click', () => openCal(calSel))
document.querySelector('#next-up').addEventListener('click', (event) => openCal(event.currentTarget.dataset.k))
document.querySelector('#cal-prev').addEventListener('click', () => moveMonth(-1))
document.querySelector('#cal-next').addEventListener('click', () => moveMonth(1))
document.querySelector('#cal-today').addEventListener('click', () => openCal(today()))
document.querySelector('#cal-close').addEventListener('click', () => calModal.hidden = true)
calModal.addEventListener('click', (event) => {
    if (event.target === calModal) calModal.hidden = true
})

calGrid.addEventListener('click', (event) => {
    const b = event.target.closest('.cd')
    if (!b) return
    calSel = b.dataset.k
    renderCal()
})

calDay.addEventListener('click', (event) => {
    const photo = event.target.closest('[data-photo]')
    if (photo) {
        openPhoto(photo.querySelector('img').src)
        return
    }
    const b = event.target.closest('[data-c]')
    if (!b) return
    const date = dates.find(d => d.id === Number(b.dataset.id))
    if (b.dataset.c === 'ics') {
        downloadIcs(date)
        return
    }
    calModal.hidden = true
    if (b.dataset.c === 'more') openMore(date)
    if (b.dataset.c === 'edit') openAdd(date)
})

//Our takes
const takesBox = document.querySelector('#more-takes')

function takeKey(name) {
    return name === 'Giulia' ? 'noteGiu' : 'noteGus'
}

function renderTakes(date, editing) {
    takesBox.innerHTML = '<label>Our notes</label><div class="takes-grid">' + ['Gustavo', 'Giulia'].map(name => {
        const text = date[takeKey(name)]
        const mine = name === selected
        if (mine && editing) {
            return `<div class="take mine">
                <span class="take-by">${name}</span>
                <textarea id="take-text" placeholder="Any self notes?..."></textarea>
                <div class="take-row">
                    <button type="button" class="ghost" data-tk="cancel">Cancel</button>
                    <button type="button" class="ghost on" data-tk="save">Save</button>
                </div>
            </div>`
        }
        return `<div class="take ${mine ? 'mine' : ''} ${text ? '' : 'empty'}">
            <div class="take-head">
                <span class="take-by">${name}</span>
                ${mine && text ? '<button type="button" class="take-ed" data-tk="edit">Edit</button>' : ''}
            </div>
            ${text ? `<p>${esc(text)}</p>`
                : mine ? '<button type="button" class="ghost" data-tk="edit">+ Add my note</button>'
                : `<p class="take-wait">${name} hasn't added notes yet</p>`}
        </div>`
    }).join('') + '</div>'

    if (editing) {
        const box = document.querySelector('#take-text')
        box.value = date[takeKey(selected)] || ''
        box.focus()
    }
}

takesBox.addEventListener('click', (event) => {
    const b = event.target.closest('[data-tk]')
    if (!b) return
    if (b.dataset.tk === 'edit') renderTakes(moreCurrent, true)
    if (b.dataset.tk === 'cancel') renderTakes(moreCurrent, false)
    if (b.dataset.tk === 'save') {
        moreCurrent[takeKey(selected)] = document.querySelector('#take-text').value.trim()
        saveDate(moreCurrent)
        renderTakes(moreCurrent, false)
    }
})

//Backup
const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const WEEK = 7 * 24 * 60 * 60 * 1000
const BACKUP_OWNER = 'gustavohaddad4@gmail.com'
const bkMsg = document.querySelector('#bk-msg')
const bkNow = document.querySelector('#bk-now')
const bkList = document.querySelector('#bk-list')
const banner = document.querySelector('#backup-banner')
let driveToken = null
let driveTokenAt = 0
let forceBackup = false

function backupRef() {
    return doc(db, 'backups', BACKUP_OWNER)
}

function isOwner() {
    return auth.currentUser.email === BACKUP_OWNER
}

async function getDriveToken() {
    if (driveToken && Date.now() - driveTokenAt < 50 * 60 * 1000) return driveToken
    driveProvider.setCustomParameters({ login_hint: auth.currentUser.email })
    const result = await reauthenticateWithPopup(auth.currentUser, driveProvider)
    driveToken = GoogleAuthProvider.credentialFromResult(result).accessToken
    driveTokenAt = Date.now()
    return driveToken
}

async function drive(url, options = {}) {
    const res = await fetch(url, { ...options, headers: { Authorization: 'Bearer ' + driveToken, ...(options.headers || {}) } })
    if (!res.ok) {
        const error = new Error('Drive error ' + res.status)
        error.status = res.status
        throw error
    }
    return res
}

async function makeFolder() {
    const res = await drive(DRIVE, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'GG Date Bucket List backups', mimeType: 'application/vnd.google-apps.folder' })
    })
    return (await res.json()).id
}

async function uploadJson(fileId, name, folderId, text) {
    const meta = fileId ? {} : { name, parents: [folderId], mimeType: 'application/json' }
    const start = await drive(`${UPLOAD}${fileId ? '/' + fileId : ''}?uploadType=resumable`, {
        method: fileId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'application/json' },
        body: JSON.stringify(meta)
    })
    const session = start.headers.get('Location')
    let res
    if (session) {
        res = await fetch(session, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: text })
    } else {
        const line = 'gg' + Date.now()
        const body = `--${line}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${line}\r\nContent-Type: application/json\r\n\r\n${text}\r\n--${line}--`
        res = await fetch(`${UPLOAD}${fileId ? '/' + fileId : ''}?uploadType=multipart`, {
            method: fileId ? 'PATCH' : 'POST',
            headers: { Authorization: 'Bearer ' + driveToken, 'Content-Type': 'multipart/related; boundary=' + line },
            body
        })
    }
    if (!res.ok) {
        const error = new Error('Upload error ' + res.status)
        error.status = res.status
        throw error
    }
    return (await res.json()).id
}

function newest(state) {
    return Object.values(state.slots || {}).sort((a, b) => b.at - a.at)[0]
}

function whenText(at) {
    return new Date(at).toLocaleString('en-AU', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

async function runBackup() {
    await getDriveToken()
    const snap = await getDoc(backupRef())
    const state = snap.exists() ? snap.data() : { slots: {}, next: 'A' }
    const last = newest(state)

    if (!forceBackup && last && last.dates >= 4 && rawDates.length < last.dates / 2) {
        forceBackup = true
        return `We have way fewer dates than in the last backup (${rawDates.length} vs ${last.dates}). Tap "Back up now" again to save anyway.`
    }
    forceBackup = false

    const slot = state.next || 'A'
    const text = JSON.stringify({ app: 'gg-date-bucket-list', version: 1, at: Date.now(), by: selected, dates: rawDates, photos: photoDocs })
    if (!state.folderId) state.folderId = await makeFolder()

    let id
    try {
        id = await uploadJson(state.slots[slot] ? state.slots[slot].id : null, `gg-backup-${slot}.json`, state.folderId, text)
    } catch (error) {
        if (error.status !== 404) throw error
        state.folderId = await makeFolder()
        id = await uploadJson(null, `gg-backup-${slot}.json`, state.folderId, text)
    }

    state.slots[slot] = { id, at: Date.now(), dates: rawDates.length, photos: photoDocs.length, by: selected }
    state.next = slot === 'A' ? 'B' : 'A'
    await setDoc(backupRef(), state)
    return 'Backed up to Google Drive ✓'
}

async function restoreSlot(slot) {
    await getDriveToken()
    const state = (await getDoc(backupRef())).data()
    const data = await (await drive(`${DRIVE}/${state.slots[slot].id}?alt=media`)).json()
    if (data.app !== 'gg-date-bucket-list') throw new Error('Not a backup file')

    const keep = data.dates.map(d => String(d.id))
    const small = []
    rawDates.forEach(d => {
        if (!keep.includes(String(d.id))) small.push(b => b.delete(doc(db, 'dates', String(d.id))))
    })
    data.dates.forEach(d => small.push(b => b.set(doc(db, 'dates', String(d.id)), d)))
    const oldPhotos = await getDocs(collection(db, 'photos'))
    oldPhotos.forEach(s => small.push(b => b.delete(s.ref)))
    for (let i = 0; i < small.length; i += 400) {
        const batch = writeBatch(db)
        small.slice(i, i + 400).forEach(op => op(batch))
        await batch.commit()
    }

    let batch = writeBatch(db)
    let size = 0
    for (const p of data.photos) {
        if (size > 4000000) {
            await batch.commit()
            batch = writeBatch(db)
            size = 0
        }
        batch.set(doc(collection(db, 'photos')), p)
        size += p.data.length
    }
    await batch.commit()
    return `Restored ${data.dates.length} dates and ${data.photos.length} photos ✓`
}

function backupError(error) {
    if (error.code === 'auth/popup-closed-by-user' || error.code === 'auth/cancelled-popup-request') return 'Backup cancelled.'
    if (error.code === 'auth/popup-blocked') return 'The browser blocked the Google window. Allow pop-ups and try again.'
    if (error.code === 'auth/user-mismatch') return 'Pick the same Google account you used to sign in.'
    if (error.status === 403) return 'Google Drive said no (403). Is the Drive API turned on?'
    return 'Something went wrong: ' + (error.code || error.message)
}

async function showBackupInfo() {
    bkList.hidden = true
    document.querySelector('#bk-btns').hidden = !isOwner()
    try {
        const snap = await getDoc(backupRef())
        const last = snap.exists() ? newest(snap.data()) : null
        document.querySelector('#bk-last').textContent = last
            ? `Last backup ${whenText(last.at)} · ${last.dates} dates, ${last.photos} photos`
            : 'No backup yet'
        if (!isOwner()) document.querySelector('#bk-last').textContent += " · saved in Gustavo's Google Drive"
        document.querySelector('#bk-dot').hidden = !last || Date.now() - last.at > WEEK
    } catch (error) {
        document.querySelector('#bk-last').textContent = 'Could not check the last backup'
    }
}

async function checkReminder() {
    if (!banner.hidden || banner.dataset.closed || !isOwner()) return
    banner.dataset.closed = 'checked'
    const snap = await getDoc(backupRef())
    const last = snap.exists() ? newest(snap.data()) : null
    if (!last || Date.now() - last.at < WEEK) return
    document.querySelector('#banner-text').textContent = `Our last backup was ${Math.floor((Date.now() - last.at) / 86400000)} days ago.`
    banner.hidden = false
}

async function backupClick(button, msg) {
    button.disabled = true
    msg.textContent = 'Backing up...'
    try {
        msg.textContent = await runBackup()
        if (!forceBackup) banner.hidden = true
        showBackupInfo()
    } catch (error) {
        msg.textContent = backupError(error)
    }
    button.disabled = false
}

bkNow.addEventListener('click', () => backupClick(bkNow, bkMsg))
document.querySelector('#banner-now').addEventListener('click', (event) => backupClick(event.currentTarget, document.querySelector('#banner-text')))
document.querySelector('#banner-close').addEventListener('click', () => {
    banner.hidden = true
    banner.dataset.closed = 'yes'
})

document.querySelector('#bk-restore').addEventListener('click', async () => {
    if (!bkList.hidden) {
        bkList.hidden = true
        return
    }
    const snap = await getDoc(backupRef())
    const slots = snap.exists() ? Object.entries(snap.data().slots || {}).sort((a, b) => b[1].at - a[1].at) : []
    bkList.innerHTML = slots.length
        ? slots.map(([slot, s]) => `<div class="bk-item">
            <div><b>${whenText(s.at)}</b><p class="bk-sub">${s.dates} dates, ${s.photos} photos</p></div>
            <button type="button" class="ghost" data-slot="${slot}">Restore this</button>
        </div>`).join('')
        : '<p class="bk-sub">No backup in your Google Drive yet.</p>'
    bkList.hidden = false
})

bkList.addEventListener('click', async (event) => {
    const b = event.target.closest('[data-slot]')
    if (!b) return
    if (!b.dataset.armed) {
        b.dataset.armed = '1'
        b.textContent = 'Tap again: replaces everything'
        return
    }
    b.disabled = true
    bkMsg.textContent = 'Restoring...'
    try {
        bkMsg.textContent = await restoreSlot(b.dataset.slot)
        bkList.hidden = true
    } catch (error) {
        bkMsg.textContent = backupError(error)
        b.disabled = false
    }
})

//Logout
document.querySelector('#logout-btn').addEventListener('click', async () => {
    localStorage.removeItem('gg-key')
    localStorage.removeItem('gg-me')
    await signOut(auth)
    location.reload()
})

//Randomiser
const surpriseModal = document.querySelector('#surprise-modal')
const reel = document.querySelector('#reel')
const reveal = document.querySelector('#reveal')
let lastPick = null
let picking = null

function spin() {
    const pool = dates.filter(d => !d.done && visible(d))
    if (!pool.length) return

    const choices = pool.length > 1 ? pool.filter(d => d.id !== lastPick) : pool
    const winner = choices[Math.floor(Math.random() * choices.length)]
    lastPick = winner.id
    picking = winner

    reveal.hidden = true
    reel.classList.remove('won')
    surpriseModal.hidden = false

    let step = 0
    let delay = 45
    function tick() {
        if (step < 14) {
            reel.textContent = pool[step % pool.length].name
            step++
            delay = delay * 1.15
            setTimeout(tick, delay)
        } else {
            showWinner()
        }
    }
    tick()
}

function showWinner() {
    reel.textContent = picking.name
    reel.classList.add('won')
    document.querySelector('#reveal-info').textContent = picking.info
    document.querySelector('#reveal-pills').innerHTML = picking.filters.map(f =>
        `<span class="pill"><i style="background:${filters[f].color}"></i>${filters[f].name}</span>`
    ).join('')
    reveal.hidden = false
}

document.querySelector('#randomizer').addEventListener('click', spin)
document.querySelector('#spin-again').addEventListener('click', spin)
document.querySelector('#reveal-go').addEventListener('click', () => surpriseModal.hidden = true)
document.querySelector('#reveal-done').addEventListener('click', () => {
    surpriseModal.hidden = true
    openDone(picking)
})
surpriseModal.addEventListener('click', (event) => {
    if (event.target === surpriseModal) surpriseModal.hidden = true
})

//Settings
const settingsModal = document.querySelector('#settings-modal')
const PALETTES = {
    'classic-dark': { name: 'Classic dark', colors: ['#111111', '#1c1c1c', '#d23434'] },
    'classic-light': { name: 'Classic light', colors: ['#e9e9e9', '#f7f7f7', '#b52828'] },
    'rose-dark': { name: 'Rosé dark', colors: ['#160a0f', '#25121a', '#ff8fab'] },
    'rose-light': { name: 'Rosé light', colors: ['#fbeef0', '#fffafa', '#8c1c3a'] },
}
let theme = localStorage.getItem('gg-theme') || 'classic-dark'

function applyTheme() {
    document.documentElement.dataset.theme = theme
    document.querySelector('#theme-pick').innerHTML = Object.keys(PALETTES).map(k =>
        `<button type="button" class="${k === theme ? 'on' : ''}" data-v="${k}">
            <span class="sw">${PALETTES[k].colors.map(c => `<i style="background:${c}"></i>`).join('')}</span>${PALETTES[k].name}
        </button>`
    ).join('')
}

document.querySelector('#settings-btn').addEventListener('click', () => {
    bkMsg.textContent = ''
    showBackupInfo()
    settingsModal.hidden = false
})
document.querySelector('#settings-close').addEventListener('click', () => settingsModal.hidden = true)
settingsModal.addEventListener('click', (event) => {
    if (event.target === settingsModal) settingsModal.hidden = true
})

document.querySelector('#theme-pick').addEventListener('click', (event) => {
    const b = event.target.closest('button')
    if (!b) return
    theme = b.dataset.v
    localStorage.setItem('gg-theme', theme)
    applyTheme()
})

applyTheme()
