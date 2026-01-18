from fastapi import FastAPI, File, UploadFile, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import HTMLResponse, JSONResponse
from typing import Tuple
from pathlib import Path
import speech_recognition as sr
from pydub import AudioSegment
from pydub.utils import which
import io
import json
import os
import tempfile
import subprocess

FFMPEG_BIN = r"C:\Users\gitli\AppData\Local\Microsoft\WinGet\Packages\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-8.0.1-full_build\bin"

ffmpeg_exe = os.path.join(FFMPEG_BIN, "ffmpeg.exe")
ffprobe_exe = os.path.join(FFMPEG_BIN, "ffprobe.exe")

if os.path.exists(ffmpeg_exe) and os.path.exists(ffprobe_exe):
    AudioSegment.converter = ffmpeg_exe
    AudioSegment.ffmpeg = ffmpeg_exe
    AudioSegment.ffprobe = ffprobe_exe
    os.environ["FFMPEG_BINARY"] = ffmpeg_exe
    os.environ["FFPROBE_BINARY"] = ffprobe_exe
    import pydub.utils
    original_which = pydub.utils.which
    
    def custom_which(program):
        if program in ["ffprobe", "ffprobe.exe"]:
            return ffprobe_exe
        elif program in ["ffmpeg", "ffmpeg.exe"]:
            return ffmpeg_exe
        else:
            return original_which(program)
    
    pydub.utils.which = custom_which
    
    original_mediainfo_json = pydub.utils.mediainfo_json
    
    def custom_mediainfo_json(file_path, read_ahead_limit=-1):
        from subprocess import Popen, PIPE
        import json
        
        command = [
            ffprobe_exe,
            "-v", "quiet",
            "-print_format", "json",
            "-show_format",
            "-show_streams",
            "-read_ahead_limit", str(read_ahead_limit),
            file_path
        ]
        
        try:
            res = Popen(command, stdout=PIPE, stderr=PIPE)
            output, stderr = res.communicate()
            
            if res.returncode != 0:
                raise Exception(f"ffprobe error: {stderr.decode('utf-8', errors='ignore')}")
            
            return json.loads(output.decode('utf-8'))
        except Exception as e:
            try:
                return original_mediainfo_json(file_path, read_ahead_limit)
            except:
                raise e
    
    pydub.utils.mediainfo_json = custom_mediainfo_json
    
    print(f"✓ FFmpeg настроен: {ffmpeg_exe}")
    print(f"✓ FFprobe настроен: {ffprobe_exe}")
else:
    ffmpeg_path = which("ffmpeg")
    if ffmpeg_path:
        ffmpeg_dir = os.path.dirname(ffmpeg_path)
        AudioSegment.converter = ffmpeg_path
        AudioSegment.ffmpeg = ffmpeg_path
        ffprobe_path = os.path.join(ffmpeg_dir, "ffprobe.exe")
        if os.path.exists(ffprobe_path):
            AudioSegment.ffprobe = ffprobe_path
            os.environ["FFMPEG_BINARY"] = ffmpeg_path
            os.environ["FFPROBE_BINARY"] = ffprobe_path
            print(f"✓ FFmpeg найден в PATH: {ffmpeg_path}")
        else:
            print(f"⚠ WARNING: ffprobe не найден в {ffmpeg_dir}")
    else:
        print(f"⚠ WARNING: ffmpeg не найден. Проверьте установку FFmpeg.")

app = FastAPI(title="Voice Word Learning Game")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = Path(__file__).parent
static_dir = BASE_DIR / "static"
templates_dir = BASE_DIR / "templates"

if static_dir.exists():
    app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")

WORDS_DATABASE = [
    {"id": 1, "word": "Hello", "translation": "Привет", "pronunciation": "[həˈloʊ]", "alternatives": ["hello", "hallo", "helo"]},
    {"id": 2, "word": "Goodbye", "translation": "До свидания", "pronunciation": "[ɡʊdˈbaɪ]", "alternatives": ["goodbye", "good bye", "good-by"]},
    {"id": 3, "word": "Thank you", "translation": "Спасибо", "pronunciation": "[θæŋk juː]", "alternatives": ["thank you", "thanks", "thankyou"]},
    {"id": 4, "word": "Please", "translation": "Пожалуйста", "pronunciation": "[pliːz]", "alternatives": ["please", "pleez"]},
    {"id": 5, "word": "Yes", "translation": "Да", "pronunciation": "[jes]", "alternatives": ["yes", "yess"]},
    {"id": 6, "word": "No", "translation": "Нет", "pronunciation": "[noʊ]", "alternatives": ["no", "know"]},
    {"id": 7, "word": "Water", "translation": "Вода", "pronunciation": "[ˈwɔːtər]", "alternatives": ["water", "watter"]},
    {"id": 8, "word": "Food", "translation": "Еда", "pronunciation": "[fuːd]", "alternatives": ["food", "fud"]},
    {"id": 9, "word": "Love", "translation": "Любовь", "pronunciation": "[lʌv]", "alternatives": ["love", "lov"]},
    {"id": 10, "word": "Friend", "translation": "Друг", "pronunciation": "[frend]", "alternatives": ["friend", "frend"]},
    {"id": 11, "word": "Cat", "translation": "Кот", "pronunciation": "[kæt]", "alternatives": ["cat", "kat"]},
    {"id": 12, "word": "Dog", "translation": "Собака", "pronunciation": "[dɔːɡ]", "alternatives": ["dog", "dogg"]},
    {"id": 13, "word": "House", "translation": "Дом", "pronunciation": "[haʊs]", "alternatives": ["house", "howse"]},
    {"id": 14, "word": "Book", "translation": "Книга", "pronunciation": "[bʊk]", "alternatives": ["book", "buk"]},
    {"id": 15, "word": "Sun", "translation": "Солнце", "pronunciation": "[sʌn]", "alternatives": ["sun", "son"]},
]

@app.get("/", response_class=HTMLResponse)
async def read_root():
    html_path = templates_dir / "index.html"
    if not html_path.exists():
        raise HTTPException(status_code=500, detail=f"Template not found: {html_path}")
    with open(html_path, "r", encoding="utf-8") as f:
        return f.read()

@app.get("/api/words")
async def get_words():
    return {"words": WORDS_DATABASE}

@app.get("/api/word/{word_id}")
async def get_word(word_id: int):
    word = next((w for w in WORDS_DATABASE if w["id"] == word_id), None)
    if not word:
        raise HTTPException(status_code=404, detail="Word not found")
    return word

@app.post("/api/check-translation")
async def check_translation(
    audio: UploadFile = File(...),
    word_id: int = Form(None),
    expected_word: str = Form(None),
    expected_translation: str = Form(None)
):
    try:
        audio_data = await audio.read()
        
        if len(audio_data) == 0:
            raise HTTPException(status_code=400, detail="Пустой аудио файл")
        
        wav_buffer = None
        temp_input = None
        temp_output = None
        
        try:
            audio_format = "webm"
            if audio.filename:
                if audio.filename.endswith('.wav'):
                    audio_format = "wav"
                elif audio.filename.endswith('.mp3'):
                    audio_format = "mp3"
                elif audio.filename.endswith('.ogg'):
                    audio_format = "ogg"
            
            temp_input = tempfile.NamedTemporaryFile(delete=False, suffix=f".{audio_format}")
            temp_input.write(audio_data)
            temp_input.close()
            temp_input_path = temp_input.name
            
            temp_output = tempfile.NamedTemporaryFile(delete=False, suffix=".wav")
            temp_output.close()
            temp_output_path = temp_output.name
            
            ffmpeg_cmd = [
                ffmpeg_exe,
                "-i", temp_input_path,
                "-acodec", "pcm_s16le",
                "-ac", "1",
                "-ar", "16000",
                "-y",
                temp_output_path
            ]
            
            result = subprocess.run(
                ffmpeg_cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=10
            )
            
            if result.returncode != 0:
                result = subprocess.run(
                    [ffmpeg_exe, "-i", temp_input_path, "-acodec", "pcm_s16le", "-ac", "1", "-ar", "16000", "-y", temp_output_path],
                    stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE,
                    timeout=10
                )
                
                if result.returncode != 0:
                    error_msg = result.stderr.decode('utf-8', errors='ignore')
                    raise Exception(f"Ошибка ffmpeg: {error_msg}")
            
            with open(temp_output_path, 'rb') as f:
                wav_data = f.read()
            
            if len(wav_data) == 0:
                raise Exception("Конвертированный файл пуст")
            
            wav_buffer = io.BytesIO(wav_data)
            wav_buffer.seek(0)
            
        except Exception as e:
            raise HTTPException(
                status_code=400, 
                detail=f"Ошибка конвертации аудио: {str(e)}. Убедитесь, что установлен ffmpeg."
            )
        finally:
            try:
                if temp_input and os.path.exists(temp_input_path):
                    os.unlink(temp_input_path)
            except:
                pass
            try:
                if temp_output and os.path.exists(temp_output_path):
                    os.unlink(temp_output_path)
            except:
                pass
        
        if wav_buffer is None or len(wav_buffer.getvalue()) == 0:
            raise HTTPException(status_code=400, detail="Не удалось конвертировать аудио")
        
        recognizer = sr.Recognizer()
        
        wav_buffer.seek(0)
        wav_data = wav_buffer.getvalue()
        
        if len(wav_data) < 4 or wav_data[:4] != b'RIFF':
            raise HTTPException(
                status_code=400,
                detail="Ошибка: конвертированный файл не является валидным WAV. Убедитесь, что установлен ffmpeg."
            )
        
        try:
            audio_file = sr.AudioFile(io.BytesIO(wav_data))
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"Ошибка создания аудио файла: {str(e)}"
            )
        
        try:
            with audio_file as source:
                try:
                    recognizer.adjust_for_ambient_noise(source, duration=0.3)
                except:
                    pass
                audio_data_recorded = recognizer.record(source)
        except Exception as e:
            raise HTTPException(
                status_code=400,
                detail=f"Ошибка чтения аудио файла: {str(e)}"
            )
        
        recognized_text = None
        try:
            recognized_text = recognizer.recognize_google(audio_data_recorded, language="en-US")
            recognized_text = recognized_text.lower().strip()
        except sr.UnknownValueError:
            try:
                recognized_text = recognizer.recognize_google(audio_data_recorded, language="ru-RU")
                recognized_text = recognized_text.lower().strip()
            except:
                pass
        
        word_data = None
        if word_id:
            word_data = next((w for w in WORDS_DATABASE if w["id"] == word_id), None)
        
        if not word_data and expected_word:
            word_data = {"word": expected_word, "alternatives": []}
        
        if not recognized_text:
            return JSONResponse({
                "success": False,
                "recognized": None,
                "is_correct": False,
                "expected": word_data.get("word", expected_word) if word_data else expected_word,
                "message": "Не удалось распознать речь. Попробуй еще раз!"
            })
        
        if word_data:
            is_correct, similarity_score = check_word_pronunciation(recognized_text, word_data)
        else:
            expected = expected_word.lower().strip() if expected_word else ""
            is_correct = expected in recognized_text or recognized_text in expected
            similarity_score = calculate_similarity(recognized_text, expected)
            is_correct = is_correct or similarity_score > 0.7
        
        return JSONResponse({
            "success": True,
            "recognized": recognized_text,
            "expected": word_data.get("word", expected_word) if word_data else expected_word,
            "is_correct": is_correct,
            "similarity": similarity_score,
            "message": "🎉 Отлично! Правильно!" if is_correct else "😔 Попробуй еще раз!"
        })
            
    except Exception as e:
        import traceback
        traceback.print_exc()
        return JSONResponse({
            "success": False,
            "recognized": None,
            "is_correct": False,
            "message": f"Ошибка обработки аудио: {str(e)}"
        }, status_code=500)

def calculate_similarity(text1: str, text2: str) -> float:
    if not text1 or not text2:
        return 0.0
    
    text1 = text1.lower().strip()
    text2 = text2.lower().strip()
    
    if text1 == text2:
        return 1.0
    
    if text1 in text2 or text2 in text1:
        return 0.8
    
    common_chars = sum(1 for c in text1 if c in text2)
    max_len = max(len(text1), len(text2))
    
    return common_chars / max_len if max_len > 0 else 0.0

def check_word_pronunciation(recognized: str, word_data: dict) -> Tuple[bool, float]:
    if not recognized:
        return False, 0.0
    
    recognized = recognized.lower().strip()
    expected = word_data.get("word", "").lower().strip()
    
    if recognized == expected:
        return True, 1.0
    
    alternatives = word_data.get("alternatives", [])
    for alt in alternatives:
        alt_lower = alt.lower().strip()
        if recognized == alt_lower:
            return True, 0.95
        if recognized in alt_lower or alt_lower in recognized:
            return True, 0.85
    
    if expected in recognized or recognized in expected:
        return True, 0.8
    
    similarity = calculate_similarity(recognized, expected)
    
    for alt in alternatives:
        alt_similarity = calculate_similarity(recognized, alt.lower().strip())
        similarity = max(similarity, alt_similarity)
    
    is_correct = similarity > 0.65
    
    return is_correct, similarity

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)

