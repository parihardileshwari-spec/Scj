import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from google import genai
from google.genai import types

app = FastAPI(title="School AI Backend")

# Jab Vercel URL mil jaye to yahan apna asli domain add karein
ALLOWED_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:5500",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://dockit-ashy.vercel.app"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)

MODEL_NAME = "gemini-3.5-flash-lite"

DEFAULT_SCHOOL_INFO = """
School Name: [Aapke school ka naam]
Timings: 8:00 AM to 2:00 PM
Rules: Neat uniform roz zaroori hai.
Teachers:
- [Teacher 1 ka naam]: Subject, Qualification aur teaching style
- [Teacher 2 ka naam]: Subject, Qualification aur teaching style
Official Website: [Aapki school website ka link]
"""


class AskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=600)
    school_context: str | None = Field(default=None, max_length=8000)


def get_genai_client() -> genai.Client:
    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY environment variable set nahi hai.")
    return genai.Client(api_key=api_key)


@app.get("/")
def health_check():
    return {"status": "ok", "service": "school-ai-backend", "model": MODEL_NAME}


@app.post("/ask")
def ask_ai(payload: AskRequest):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Kripya ek sahi sawaal likhein.")

    context_text = (payload.school_context or "").strip() or DEFAULT_SCHOOL_INFO.strip()

    system_instruction = (
        "Aap school ke ek madadgar, vinamra aur saaf AI assistant hain. "
        "Neeche di gayi School Info ke aadhar par chhota aur sahi jawab dein. "
        "Agar koi jaankari School Info mein nahi hai, to saaf bata dein ki abhi uski pakki jaankari nahi hai."
    )

    prompt = f"""School Info:
{context_text}

Student Question:
{question}
"""

    try:
        client = get_genai_client()
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system_instruction,
                temperature=0.3,
                max_output_tokens=500,
            ),
        )
        answer = (response.text or "").strip()
        if not answer:
            raise HTTPException(status_code=502, detail="AI se khaali jawab aaya.")
        return {"answer": answer}

    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"AI request poori nahi ho saki: {str(exc)}",
        )
