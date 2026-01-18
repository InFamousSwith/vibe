let currentWordIndex = 0;
let words = [];
let score = 0;
let isRecording = false;
let mediaRecorder = null;
let audioChunks = [];
let cameraStream = null;
let recordingStream = null;

const cameraVideo = document.getElementById('cameraVideo');
const wordText = document.getElementById('wordText');
const wordTranscription = document.getElementById('wordTranscription');
const wordTranslation = document.getElementById('wordTranslation');
const recordBtn = document.getElementById('recordBtn');
const recordingIndicator = document.getElementById('recordingIndicator');
const result = document.getElementById('result');
const resultIcon = document.getElementById('resultIcon');
const resultText = document.getElementById('resultText');
const recognizedText = document.getElementById('recognizedText');
const scoreElement = document.getElementById('score');
const progressFill = document.getElementById('progressFill');
const currentWordElement = document.getElementById('currentWord');
const totalWordsElement = document.getElementById('totalWords');

const successSound = document.getElementById('successSound');
const errorSound = document.getElementById('errorSound');
const recordSound = document.getElementById('recordSound');

// Web Audio API для генерации звуков
let audioContext = null;
let audioContextInitialized = false;

async function initAudioContext() {
    if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
    }
    
    // Активируем контекст при первом взаимодействии пользователя
    if (audioContext.state === 'suspended' && !audioContextInitialized) {
        try {
            await audioContext.resume();
            audioContextInitialized = true;
        } catch (e) {
            console.warn('Не удалось активировать AudioContext:', e);
        }
    }
}

// Улучшенная генерация звуков
async function playSuccessSound() {
    try {
        await initAudioContext();
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        
        const now = audioContext.currentTime;
        
        // Создаем аккорд из трех нот (мажорное трезвучие)
        const notes = [
            { freq: 523.25, time: 0 },      // C5
            { freq: 659.25, time: 0.05 },  // E5
            { freq: 783.99, time: 0.1 }     // G5
        ];
        
        notes.forEach((note, index) => {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.type = 'sine';
            oscillator.frequency.setValueAtTime(note.freq, now + note.time);
            
            gainNode.gain.setValueAtTime(0, now + note.time);
            gainNode.gain.linearRampToValueAtTime(0.15, now + note.time + 0.05);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + note.time + 0.4);
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.start(now + note.time);
            oscillator.stop(now + note.time + 0.4);
        });
        
        // Добавляем финальный "ding"
        setTimeout(() => {
            const ding = audioContext.createOscillator();
            const dingGain = audioContext.createGain();
            
            ding.type = 'sine';
            ding.frequency.setValueAtTime(1046.5, audioContext.currentTime); // C6
            
            dingGain.gain.setValueAtTime(0.2, audioContext.currentTime);
            dingGain.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.2);
            
            ding.connect(dingGain);
            dingGain.connect(audioContext.destination);
            
            ding.start(audioContext.currentTime);
            ding.stop(audioContext.currentTime + 0.2);
        }, 300);
        
    } catch (e) {
        console.warn('Не удалось воспроизвести звук успеха:', e);
    }
}

async function playErrorSound() {
    try {
        await initAudioContext();
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        
        const now = audioContext.currentTime;
        
        // Два коротких низких звука
        for (let i = 0; i < 2; i++) {
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            
            oscillator.type = 'sawtooth'; // Более резкий звук
            oscillator.frequency.setValueAtTime(150 - i * 20, now + i * 0.15);
            
            gainNode.gain.setValueAtTime(0.15, now + i * 0.15);
            gainNode.gain.exponentialRampToValueAtTime(0.01, now + i * 0.15 + 0.2);
            
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            
            oscillator.start(now + i * 0.15);
            oscillator.stop(now + i * 0.15 + 0.2);
        }
    } catch (e) {
        console.warn('Не удалось воспроизвести звук ошибки:', e);
    }
}

async function playRecordSound() {
    try {
        await initAudioContext();
        if (audioContext.state === 'suspended') {
            await audioContext.resume();
        }
        
        const now = audioContext.currentTime;
        
        // Восходящий тон для начала записи
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();
        
        oscillator.type = 'sine';
        oscillator.frequency.setValueAtTime(300, now);
        oscillator.frequency.linearRampToValueAtTime(500, now + 0.15);
        
        gainNode.gain.setValueAtTime(0.12, now);
        gainNode.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
        
        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);
        
        oscillator.start(now);
        oscillator.stop(now + 0.15);
    } catch (e) {
        console.warn('Не удалось воспроизвести звук записи:', e);
    }
}

// Инициализация
async function init() {
    try {
        // Запускаем камеру (не блокируем игру, если не получилось)
        startCamera().catch(err => {
            console.warn('Камера не запустилась, продолжаем без нее:', err);
        });
        
        // Загружаем слова
        const response = await fetch('/api/words');
        const data = await response.json();
        words = data.words;
        
        if (words.length === 0) {
            wordText.textContent = 'Нет слов для изучения';
            return;
        }
        
        totalWordsElement.textContent = words.length;
        loadWord(0);
    } catch (error) {
        console.error('Ошибка инициализации:', error);
        wordText.textContent = 'Ошибка загрузки';
        alert('Ошибка: ' + error.message);
    }
}

// Запуск камеры
async function startCamera() {
    // Убеждаемся, что видео элемент видим
    cameraVideo.style.display = 'block';
    
    try {
        // Оптимизированные параметры для плавной работы
        // Используем более низкое разрешение для лучшей производительности
        const constraints = {
            video: {
                facingMode: 'user',
                width: { ideal: 640, max: 1280 },
                height: { ideal: 480, max: 720 },
                frameRate: { ideal: 30, max: 30 }
            },
            audio: true
        };
        
        try {
            cameraStream = await navigator.mediaDevices.getUserMedia(constraints);
        } catch (e) {
            // Если не получилось, пробуем без ограничений разрешения
            console.warn('Не удалось с оптимизированными параметрами, пробуем базовые:', e);
            try {
                cameraStream = await navigator.mediaDevices.getUserMedia({ 
                    video: { facingMode: 'user' }, 
                    audio: true 
                });
            } catch (e2) {
                // Если и это не работает, пробуем только video
                console.warn('Не удалось с facingMode, пробуем только video:', e2);
                cameraStream = await navigator.mediaDevices.getUserMedia({ 
                    video: true, 
                    audio: true 
                });
            }
        }
        
        if (cameraStream) {
            cameraVideo.srcObject = cameraStream;
            cameraVideo.style.display = 'block';
            
            // Оптимизация воспроизведения
            cameraVideo.setAttribute('playsinline', '');
            cameraVideo.setAttribute('webkit-playsinline', '');
            cameraVideo.muted = true; // Отключаем звук для лучшей производительности
            
            // Ждем загрузки метаданных перед воспроизведением
            await new Promise((resolve) => {
                cameraVideo.onloadedmetadata = () => {
                    cameraVideo.play()
                        .then(() => {
                            console.log('✓ Камера запущена успешно');
                            resolve();
                        })
                        .catch(e => {
                            console.warn('Ошибка воспроизведения видео:', e);
                            resolve();
                        });
                };
            });
        } else {
            throw new Error('Не удалось получить поток с камеры');
        }
    } catch (error) {
        console.error('Ошибка доступа к камере:', error);
        
        // Показываем понятное сообщение об ошибке
        let errorMessage = 'Не удалось получить доступ к камере. ';
        if (error.name === 'NotReadableError') {
            errorMessage += 'Камера уже используется другим приложением. Закройте другие приложения, использующие камеру.';
        } else if (error.name === 'NotAllowedError') {
            errorMessage += 'Разрешите доступ к камере в настройках браузера.';
        } else if (error.name === 'NotFoundError') {
            errorMessage += 'Камера не найдена. Убедитесь, что камера подключена.';
        } else {
            errorMessage += 'Проверьте разрешения и попробуйте обновить страницу.';
        }
        
        // Показываем предупреждение, но не останавливаем игру
        console.warn(errorMessage);
        
        // Продолжаем без камеры (игра может работать и без нее)
        cameraVideo.style.display = 'none';
        document.body.classList.add('no-camera');
    }
}

// Загрузка слова
function loadWord(index) {
    if (index >= words.length) {
        // Игра завершена
        showCompletion();
        return;
    }
    
    // Останавливаем все активные записи и освобождаем треки
    if (isRecording && mediaRecorder && mediaRecorder.state !== 'inactive') {
        try {
            mediaRecorder.stop();
        } catch (e) {
            console.warn('Ошибка при остановке записи:', e);
        }
    }
    
    // Освобождаем аудио треки от предыдущей записи
    if (recordingStream) {
        recordingStream.getTracks().forEach(track => {
            if (track.readyState !== 'ended') {
                track.stop();
            }
        });
        recordingStream = null;
    }
    
    // Сбрасываем состояние
    isRecording = false;
    mediaRecorder = null;
    audioChunks = [];
    
    currentWordIndex = index;
    const word = words[index];
    
    wordText.textContent = word.word;
    wordTranscription.textContent = word.pronunciation || '[транскрипция]';
    wordTranslation.textContent = word.translation;
    
    // Сброс состояния UI
    result.style.display = 'none';
    recordBtn.classList.remove('recording');
    recordingIndicator.style.display = 'none';
    recordBtn.disabled = false;
    
    // Обновление прогресса
    currentWordElement.textContent = index + 1;
    const progress = ((index + 1) / words.length) * 100;
    progressFill.style.width = progress + '%';
}

// Функция для полного сброса состояния записи
function resetRecordingState() {
    isRecording = false;
    recordBtn.disabled = false;
    recordBtn.classList.remove('recording');
    recordingIndicator.style.display = 'none';
    
    // Останавливаем MediaRecorder если он активен
    if (mediaRecorder && mediaRecorder.state !== 'inactive') {
        try {
            mediaRecorder.stop();
        } catch (e) {
            console.warn('Ошибка при остановке MediaRecorder:', e);
        }
    }
    mediaRecorder = null;
    audioChunks = [];
    
    // Останавливаем треки записи (но не камеры)
    if (recordingStream && recordingStream !== cameraStream) {
        recordingStream.getTracks().forEach(track => {
            if (track.readyState !== 'ended') {
                track.stop();
            }
        });
        recordingStream = null;
    }
}

// Начало записи
async function startRecording() {
    // Принудительно сбрасываем состояние, если что-то пошло не так
    if (isRecording) {
        console.warn('Попытка начать запись, когда isRecording = true. Сбрасываем состояние.');
        resetRecordingState();
        // Небольшая задержка для завершения предыдущих операций
        await new Promise(resolve => setTimeout(resolve, 200));
    }
    
    try {
        // Убеждаемся, что предыдущие треки остановлены
        if (recordingStream) {
            recordingStream.getTracks().forEach(track => {
                if (track.readyState !== 'ended') {
                    track.stop();
                }
            });
            recordingStream = null;
        }
        
        // Небольшая задержка для освобождения ресурсов
        await new Promise(resolve => setTimeout(resolve, 100));
        
        // Используем тот же stream что и для камеры, или получаем только аудио
        let stream;
        if (cameraStream) {
            // Используем аудио из потока камеры
            const audioTracks = cameraStream.getAudioTracks();
            if (audioTracks.length > 0 && audioTracks[0].readyState === 'live') {
                stream = new MediaStream([audioTracks[0]]);
            } else {
                stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            }
        } else {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }
        
        // Сохраняем поток для последующего освобождения
        recordingStream = stream;
        
        // Пробуем использовать WAV формат, если поддерживается
        let mimeType = 'audio/webm';
        if (MediaRecorder.isTypeSupported('audio/webm;codecs=opus')) {
            mimeType = 'audio/webm;codecs=opus';
        } else if (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus')) {
            mimeType = 'audio/ogg;codecs=opus';
        }
        
        // Проверяем поддержку MediaRecorder
        if (!MediaRecorder.isTypeSupported(mimeType)) {
            // Пробуем базовые форматы
            if (MediaRecorder.isTypeSupported('audio/webm')) {
                mimeType = 'audio/webm';
            } else if (MediaRecorder.isTypeSupported('audio/ogg')) {
                mimeType = 'audio/ogg';
            } else {
                mimeType = ''; // Используем формат по умолчанию
            }
        }
        
        try {
            if (mimeType) {
                mediaRecorder = new MediaRecorder(stream, { mimeType: mimeType });
            } else {
                mediaRecorder = new MediaRecorder(stream);
            }
        } catch (e) {
            console.warn('Не удалось создать MediaRecorder с форматом, используем по умолчанию:', e);
            try {
                mediaRecorder = new MediaRecorder(stream);
            } catch (e2) {
                console.error('Критическая ошибка создания MediaRecorder:', e2);
                throw new Error('Браузер не поддерживает запись аудио. Попробуйте другой браузер.');
            }
        }
        
        audioChunks = [];
        
        mediaRecorder.ondataavailable = (event) => {
            console.log('Получены данные аудио:', event.data.size, 'байт, тип:', event.data.type);
            if (event.data && event.data.size > 0) {
                audioChunks.push(event.data);
                console.log('Добавлен чанк. Всего чанков:', audioChunks.length, 'Общий размер:', audioChunks.reduce((sum, chunk) => sum + chunk.size, 0), 'байт');
            } else {
                console.warn('Получен пустой чанк данных. Это нормально для начала записи, но не для конца.');
            }
        };
        
        mediaRecorder.onstop = async () => {
            console.log('Запись остановлена. Состояние:', mediaRecorder.state);
            console.log('Всего чанков:', audioChunks.length);
            console.log('Общий размер данных:', audioChunks.reduce((sum, chunk) => sum + chunk.size, 0), 'байт');
            
            // Небольшая задержка, чтобы убедиться, что все данные получены
            await new Promise(resolve => setTimeout(resolve, 100));
            
            if (audioChunks.length === 0) {
                console.error('Нет записанных данных. Состояние MediaRecorder:', mediaRecorder.state);
                resetRecordingState();
                alert('Не удалось записать аудио. Убедитесь, что микрофон работает и попробуйте еще раз.');
                return;
            }
            
            try {
                const audioBlob = new Blob(audioChunks, { type: mediaRecorder.mimeType || 'audio/webm' });
                console.log('Создан Blob размером:', audioBlob.size, 'байт');
                
                if (audioBlob.size === 0) {
                    resetRecordingState();
                    alert('Записанный файл пуст. Попробуйте еще раз.');
                    return;
                }
                
                await checkTranslation(audioBlob);
            } catch (error) {
                console.error('Ошибка при обработке записи:', error);
                resetRecordingState();
                alert('Ошибка обработки аудио: ' + error.message);
            } finally {
                // Сбрасываем флаг записи после обработки
                isRecording = false;
                
                // Останавливаем треки только если это не поток камеры
                if (recordingStream && recordingStream !== cameraStream) {
                    recordingStream.getTracks().forEach(track => {
                        if (track.readyState !== 'ended') {
                            track.stop();
                        }
                    });
                    recordingStream = null;
                } else if (recordingStream === cameraStream) {
                    // Не обнуляем поток камеры, только сбрасываем ссылку на запись
                    recordingStream = null;
                }
            }
        };
        
        mediaRecorder.onerror = (event) => {
            console.error('Ошибка MediaRecorder:', event);
            resetRecordingState();
            alert('Ошибка записи аудио: ' + (event.error?.message || 'Неизвестная ошибка'));
        };
        
        // Запускаем запись
        try {
            // Проверяем, что MediaRecorder готов
            if (!mediaRecorder || mediaRecorder.state === 'inactive') {
                // Записываем кусками по 100мс для более частого получения данных
                // Это гарантирует, что данные будут записаны даже при короткой записи
                try {
                    mediaRecorder.start(100);
                    console.log('Запись начата, формат:', mediaRecorder.mimeType);
                    console.log('Состояние MediaRecorder:', mediaRecorder.state);
                } catch (startError) {
                    console.error('Ошибка запуска MediaRecorder:', startError);
                    // Пробуем без параметров
                    try {
                        mediaRecorder.start();
                        console.log('Запись начата без параметров');
                    } catch (startError2) {
                        throw new Error('Не удалось начать запись. Возможно, микрофон занят другим приложением.');
                    }
                }
            }
            isRecording = true;
            
            // Проверяем состояние через небольшую задержку
            setTimeout(() => {
                if (mediaRecorder.state === 'recording') {
                    console.log('✓ Запись активна');
                } else {
                    console.warn('⚠ Запись не активна, состояние:', mediaRecorder.state);
                }
            }, 200);
            
            recordBtn.classList.add('recording');
            recordingIndicator.style.display = 'flex';
            recordBtn.disabled = true;
            
            // Звук начала записи (асинхронно, не блокируем)
            playRecordSound().catch(e => console.warn('Звук не воспроизведен:', e));
            
            // Эффект частиц при записи (упрощенный)
            setTimeout(() => createRecordingParticles(), 50);
            
            // Минимальное время записи - 500мс, чтобы данные успели накопиться
            let minRecordTime = 500;
            let recordStartTime = Date.now();
            
            // Автоматическая остановка через 5 секунд
            setTimeout(() => {
                if (isRecording) {
                    // Убеждаемся, что прошло минимум времени
                    const elapsed = Date.now() - recordStartTime;
                    if (elapsed < minRecordTime) {
                        setTimeout(() => stopRecording(), minRecordTime - elapsed);
                    } else {
                        stopRecording();
                    }
                }
            }, 5000);
            
        } catch (e) {
            console.error('Ошибка запуска записи:', e);
            resetRecordingState();
            alert('Не удалось начать запись: ' + e.message);
            return;
        }
        
    } catch (error) {
        console.error('Ошибка доступа к микрофону:', error);
        resetRecordingState();
        alert('Не удалось получить доступ к микрофону. Проверьте разрешения.');
    }
}

// Остановка записи
function stopRecording() {
    if (!isRecording || !mediaRecorder) {
        console.log('Запись уже остановлена или не была начата');
        return;
    }
    
    try {
        console.log('Останавливаем запись. Текущее состояние:', mediaRecorder.state);
        console.log('Текущее количество чанков:', audioChunks.length);
        
        if (mediaRecorder.state === 'recording') {
            // Запрашиваем финальные данные перед остановкой
            mediaRecorder.requestData();
            
            // Небольшая задержка, чтобы данные успели прийти
            setTimeout(() => {
                try {
                    if (mediaRecorder.state === 'recording') {
                        mediaRecorder.stop();
                    }
                } catch (e) {
                    console.error('Ошибка при финальной остановке:', e);
                }
            }, 100);
        } else if (mediaRecorder.state === 'paused') {
            mediaRecorder.resume();
            mediaRecorder.requestData();
            setTimeout(() => {
                try {
                    if (mediaRecorder.state !== 'inactive') {
                        mediaRecorder.stop();
                    }
                } catch (e) {
                    console.error('Ошибка при остановке после resume:', e);
                }
            }, 100);
        } else {
            console.warn('Неожиданное состояние MediaRecorder:', mediaRecorder.state);
            try {
                mediaRecorder.stop();
            } catch (e) {
                console.error('Ошибка при остановке:', e);
            }
        }
        
        isRecording = false;
        recordBtn.classList.remove('recording');
        recordingIndicator.style.display = 'none';
    } catch (error) {
        console.error('Ошибка при остановке записи:', error);
        resetRecordingState();
    }
}

// Проверка произношения
async function checkTranslation(audioBlob) {
    const formData = new FormData();
    formData.append('audio', audioBlob, 'recording.webm');
    formData.append('word_id', words[currentWordIndex].id);
    formData.append('expected_word', words[currentWordIndex].word); // Теперь проверяем произношение иностранного слова
    
    try {
        const response = await fetch('/api/check-translation', {
            method: 'POST',
            body: formData
        });
        
        if (!response.ok) {
            const errorText = await response.text();
            console.error('HTTP ошибка:', response.status, errorText);
            throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        // Проверяем, что ответ не пустой
        const responseText = await response.text();
        if (!responseText || responseText.trim() === '') {
            console.error('Пустой ответ от сервера');
            throw new Error('Пустой ответ от сервера');
        }
        
        let data;
        try {
            data = JSON.parse(responseText);
        } catch (parseError) {
            console.error('Ошибка парсинга JSON:', parseError, 'Ответ:', responseText);
            throw new Error('Неверный формат ответа от сервера');
        }
        
        // Проверяем, что данные получены
        if (!data) {
            throw new Error('Пустой ответ от сервера');
        }
        
        showResult(data);
        
    } catch (error) {
        console.error('Ошибка проверки:', error);
        showResult({
            success: false,
            is_correct: false,
            recognized: null,
            expected: words[currentWordIndex]?.translation || '',
            message: 'Ошибка проверки. Попробуй еще раз!'
        });
    }
}

// Показать результат
function showResult(data) {
    // Проверяем, что data не null и содержит нужные поля
    if (!data) {
        console.error('showResult получил null или undefined');
        data = {
            success: false,
            is_correct: false,
            recognized: null,
            expected: '',
            message: 'Ошибка обработки результата. Попробуй еще раз!'
        };
    }
    
    // Убеждаемся, что все необходимые поля присутствуют
    if (typeof data.is_correct === 'undefined') {
        data.is_correct = false;
    }
    if (!data.message) {
        data.message = data.is_correct ? '🎉 Отлично! Правильно!' : '😔 Попробуй еще раз!';
    }
    
    result.style.display = 'block';
    
    if (data.is_correct) {
        result.className = 'result correct';
        resultIcon.textContent = '🎉';
        resultText.textContent = data.message || 'Отлично! Правильно!';
        score += 10;
        scoreElement.textContent = score;
        
        // Анимация счета
        scoreElement.classList.remove('score-pop');
        setTimeout(() => {
            scoreElement.classList.add('score-pop');
        }, 10);
        
        // Звук успеха (асинхронно, не блокируем)
        playSuccessSound().catch(e => console.warn('Звук не воспроизведен:', e));
        
        // Улучшенный конфетти
        createConfetti();
        
        // Эффект пульсации для слова
        wordText.style.animation = 'none';
        setTimeout(() => {
            wordText.style.animation = 'success-pulse 0.6s ease-out';
        }, 10);
        
        // Переход к следующему слову через 2 секунды
        setTimeout(() => {
            loadWord(currentWordIndex + 1);
        }, 2000);
    } else {
        result.className = 'result incorrect';
        resultIcon.textContent = '😔';
        resultText.textContent = data.message || 'Попробуй еще раз!';
        
        // Звук ошибки (асинхронно, не блокируем)
        playErrorSound().catch(e => console.warn('Звук не воспроизведен:', e));
        
        // Эффект тряски для слова
        wordText.style.animation = 'none';
        setTimeout(() => {
            wordText.style.animation = 'shake 0.5s ease-out';
        }, 10);
        
        // Сразу сбрасываем состояние записи полностью
        resetRecordingState();
        
        // Дополнительная проверка через небольшую задержку
        setTimeout(() => {
            // Убеждаемся, что все сброшено
            if (isRecording) {
                console.warn('isRecording все еще true после resetRecordingState, принудительно сбрасываем');
                resetRecordingState();
            }
            recordBtn.disabled = false;
            recordBtn.classList.remove('recording');
            recordingIndicator.style.display = 'none';
        }, 100);
    }
    
    if (data.recognized) {
        recognizedText.textContent = `Распознано: "${data.recognized}"`;
    } else {
        recognizedText.textContent = '';
    }
}

// Показать завершение игры
function showCompletion() {
    wordText.textContent = '🎊 Поздравляем! 🎊';
    wordHint.textContent = `Вы набрали ${score} очков!`;
    recordBtn.style.display = 'none';
    result.style.display = 'block';
    result.className = 'result correct';
    resultIcon.textContent = '🏆';
    resultText.textContent = 'Вы прошли все слова!';
    recognizedText.textContent = '';
    createConfetti();
}

// Оптимизированный конфетти эффект (меньше частиц для производительности)
function createConfetti() {
    const canvas = document.getElementById('confettiCanvas');
    const ctx = canvas.getContext('2d');
    
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    const confetti = [];
    const emojis = ['🎉', '✨', '⭐', '💫', '🌟', '🎊'];
    const colors = ['#ff6b6b', '#4ecdc4', '#45b7d1', '#f9ca24', '#6c5ce7', '#a29bfe'];
    
    // Уменьшено количество частиц (40 вместо 200) для лучшей производительности
    const particleCount = 40;
    for (let i = 0; i < particleCount; i++) {
        const isEmoji = Math.random() > 0.6; // Больше цветных частиц
        confetti.push({
            x: Math.random() * canvas.width,
            y: -Math.random() * canvas.height * 0.3,
            r: Math.random() * 6 + 4,
            color: colors[Math.floor(Math.random() * colors.length)],
            emoji: isEmoji ? emojis[Math.floor(Math.random() * emojis.length)] : null,
            rotation: Math.random() * Math.PI * 2,
            rotationSpeed: (Math.random() - 0.5) * 0.15,
            vx: (Math.random() - 0.5) * 1.5,
            vy: Math.random() * 2 + 2,
            life: 1.0
        });
    }
    
    let frame = 0;
    const maxFrames = 180; // Ограничиваем анимацию
    
    function animate() {
        // Используем requestAnimationFrame только если есть активные частицы
        let activeCount = 0;
        
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        confetti.forEach((c) => {
            if (c.life > 0 && c.y < canvas.height + 50) {
                activeCount++;
                
                ctx.save();
                ctx.globalAlpha = c.life;
                ctx.translate(c.x, c.y);
                ctx.rotate(c.rotation);
                
                if (c.emoji) {
                    // Рисуем эмодзи (оптимизировано)
                    ctx.font = `${c.r * 2.5}px Arial`;
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.fillText(c.emoji, 0, 0);
                } else {
                    // Рисуем цветной круг (быстрее чем квадрат)
                    ctx.fillStyle = c.color;
                    ctx.beginPath();
                    ctx.arc(0, 0, c.r, 0, Math.PI * 2);
                    ctx.fill();
                }
                
                ctx.restore();
                
                // Обновляем позицию
                c.rotation += c.rotationSpeed;
                c.x += c.vx;
                c.y += c.vy;
                c.vy += 0.15; // Гравитация
                c.life -= 0.008; // Постепенное затухание
            }
        });
        
        frame++;
        if (activeCount > 0 && frame < maxFrames) {
            requestAnimationFrame(animate);
        } else {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
    }
    
    animate();
}

// Эффект частиц при записи
function createRecordingParticles() {
    const canvas = document.getElementById('confettiCanvas');
    const ctx = canvas.getContext('2d');
    
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    
    const particles = [];
    const colors = ['#ff6b6b', '#ff4757', '#ff3838'];
    
    for (let i = 0; i < 30; i++) {
        const angle = (Math.PI * 2 / 30) * i;
        particles.push({
            x: window.innerWidth / 2,
            y: window.innerHeight * 0.75,
            vx: Math.cos(angle) * (Math.random() * 3 + 2),
            vy: Math.sin(angle) * (Math.random() * 3 + 2),
            r: Math.random() * 4 + 2,
            color: colors[Math.floor(Math.random() * colors.length)],
            life: 1.0
        });
    }
    
    function animate() {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        
        let alive = false;
        
        particles.forEach((p) => {
            if (p.life > 0) {
                alive = true;
                ctx.save();
                ctx.globalAlpha = p.life;
                ctx.fillStyle = p.color;
                ctx.shadowBlur = 15;
                ctx.shadowColor = p.color;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
                
                p.x += p.vx;
                p.y += p.vy;
                p.vy += 0.2;
                p.life -= 0.02;
            }
        });
        
        if (alive) {
            requestAnimationFrame(animate);
        }
    }
    
    animate();
}

// Инициализация AudioContext при первом клике
recordBtn.addEventListener('mousedown', async () => {
    // Активируем AudioContext при первом взаимодействии
    if (!audioContextInitialized) {
        await initAudioContext();
        audioContextInitialized = true;
    }
    startRecording();
});
recordBtn.addEventListener('mouseup', stopRecording);
recordBtn.addEventListener('mouseleave', stopRecording);

// Для мобильных устройств
recordBtn.addEventListener('touchstart', (e) => {
    e.preventDefault();
    startRecording();
});

recordBtn.addEventListener('touchend', (e) => {
    e.preventDefault();
    stopRecording();
});

// Инициализация при загрузке
init();

