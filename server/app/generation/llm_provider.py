"""OpenAI GPT-4.1 answer generation module for grounded RAG prompts."""

from __future__ import annotations

from typing import List

from server.app.core.config import get_settings
from server.app.retrieval.reranker import RerankedChunk


def build_grounded_prompt(
    system_instructions: str,
    question: str,
    contexts: List[RerankedChunk],
) -> str:
  blocks = [
      f"[{i + 1}] {c.chunk.source_filename} (p. {c.chunk.page_number}, {c.chunk.section})\n{c.chunk.content}"
      for i, c in enumerate(contexts)
  ]
  context_str = "\n\n".join(blocks) or "No matching context found."
  return (
      f"{system_instructions}\n\n"
      "Answer strictly using the CONTEXT below. Cite evidence as [1], [2].\n\n"
      f"QUESTION:\n{question}\n\n"
      f"CONTEXT:\n{context_str}\n\n"
      "ANSWER:"
  )


def generate_answer(
    system_instructions: str,
    question: str,
    contexts: List[RerankedChunk],
    temperature: float = 0.2,
) -> str:
  settings = get_settings()
  if not contexts:
    return "Based on the provided knowledge base, I do not have enough evidence to answer this question."

  if not settings.openai_api_key:
    top = contexts[0]
    return f"According to {top.chunk.source_filename} ({top.chunk.section}): {top.chunk.content} [1]"

  from openai import OpenAI  # type: ignore

  client = OpenAI(api_key=settings.openai_api_key)
  prompt = build_grounded_prompt(system_instructions, question, contexts)
  response = client.chat.completions.create(
      model=settings.openai_model,
      temperature=temperature,
      messages=[
          {
              "role": "system",
              "content": "You are a grounded RAG assistant. Answer strictly from retrieved context.",
          },
          {"role": "user", "content": prompt},
      ],
  )
  return (response.choices[0].message.content or "").strip()
