
let aiClientPromise;

const MODEL_NAME = 'gemini-3.5-flash-lite';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';

const MIN_QUESTIONS = 25;
const MAX_QUESTIONS = 30;

const GENERATION_TIMEOUT = 600000;

const MAX_ATTEMPTS = 4;
const GROQ_MAX_ATTEMPTS = 2;

const RETRY_DELAYS = [5000, 15000, 30000, 45000];
const QUESTION_FALLBACKS = [30, 25];

const MAX_OUTPUT_TOKENS = 32768;
const GROQ_MAX_OUTPUT_TOKENS = 16384;

// ======================================================
// AI CLIENT
// ======================================================

const getAIClient = async () => {
  if (!process.env.GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is missing from .env');
  }

  if (!aiClientPromise) {
    aiClientPromise = import('@google/genai').then(
      ({ GoogleGenAI }) =>
        new GoogleGenAI({
          apiKey: process.env.GEMINI_API_KEY,
        }),
    );
  }

  return aiClientPromise;
};

// ======================================================
// ERROR HANDLING
// ======================================================

const getErrorStatus = error => {
  const values = [
    error.status,
    error.statusCode,
    error.response?.status,
  ];

  for (const value of values) {
    const status = Number(value);

    if (Number.isInteger(status) && status >= 400) {
      return status;
    }
  }

  return null;
};

const isRetryableError = error => {
  if (error.retryable === true) return true;
  if (error.retryable === false) return false;

  const status = getErrorStatus(error);

  if ([408, 409, 425, 429, 500, 502, 503, 504].includes(status)) {
    const message = String(error.message || '').toLowerCase();

    if (
      status === 429 &&
      (
        message.includes('billing') ||
        message.includes('daily quota') ||
        message.includes('quota exceeded') ||
        message.includes('limit: 0')
      )
    ) {
      return false;
    }

    return true;
  }

  if ([400, 401, 403, 404, 413, 422].includes(status)) {
    return false;
  }

  const code = String(error.code || '').toUpperCase();

  const temporaryCodes = [
    'ECONNRESET',
    'ECONNREFUSED',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'ENETUNREACH',
    'ECONNABORTED',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_HEADERS_TIMEOUT',
  ];

  if (temporaryCodes.includes(code)) {
    return true;
  }

  const message = String(error.message || '').toLowerCase();

  const temporaryMessages = [
    'timeout',
    'timed out',
    'network error',
    'fetch failed',
    'socket hang up',
    'connection reset',
    'connection refused',
    'temporarily unavailable',
    'too many requests',
    'rate limit',
    'service unavailable',
    'internal server error',
    'server error',
    'bad gateway',
    'gateway timeout',
    'overloaded',
    'resource_exhausted',
    'deadline_exceeded',
    'empty response',
    'invalid json',
    'unexpected end of json',
  ];

  return temporaryMessages.some(text =>
    message.includes(text),
  );
};

const getRetryDelay = (error, attempt) => {
  const retryAfter =
    error.headers?.get?.('retry-after') ||
    error.response?.headers?.['retry-after'];

  if (retryAfter) {
    const seconds = Number(retryAfter);

    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 60000);
    }

    const dateDelay =
      new Date(retryAfter).getTime() - Date.now();

    if (dateDelay > 0) {
      return Math.min(dateDelay, 60000);
    }
  }

  return RETRY_DELAYS[attempt - 1] || 30000;
};

const sleep = ms =>
  new Promise(resolve => setTimeout(resolve, ms));

// ======================================================
// GEMINI CONNECTION TEST
// ======================================================

const testGemini = async () => {
  const ai = await getAIClient();

  let lastError;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      console.log(
        `Gemini connection test: ${attempt}/${MAX_ATTEMPTS}`,
      );

      const response = await ai.models.generateContent({
        model: MODEL_NAME,
        contents:
          'Reply with exactly: PaperWise AI Gemini connection successful.',
        config: {
          httpOptions: {
            timeout: GENERATION_TIMEOUT,
          },
        },
      });

      return response.text;
    } catch (error) {
      lastError = error;

      if (
        !isRetryableError(error) ||
        attempt === MAX_ATTEMPTS
      ) {
        throw error;
      }

      const delay = getRetryDelay(error, attempt);

      console.log(
        `Gemini connection failed. Retrying in ${delay / 1000} seconds.`,
      );

      await sleep(delay);
    }
  }

  throw lastError;
};

// ======================================================
// ANALYSIS PROMPT
// ======================================================

const createAnalysisPrompt = (
  documents,
  papers,
  syllabus,
  questionLimit,
) => {
  const documentContent = documents
    .map(
      (doc, index) => `
DOCUMENT ${index + 1}
Category: ${doc.category}
Filename: ${doc.filename || doc.name || 'Not available'}

CONTENT:
${doc.text}
`,
    )
    .join('\n\n');

  return `
You are PaperWise AI, an expert GTU university examination preparation assistant.

Analyze ALL uploaded previous-year question papers and syllabus documents.

Generate ${MIN_QUESTIONS} to ${questionLimit} useful questions with complete exam-ready solutions.

Write in simple English. Maintain technical accuracy. Use professional Markdown formatting.

UPLOADED DOCUMENTS:
${documentContent}

DOCUMENT INFORMATION:
- Previous-year question paper files: ${papers.length}
- Syllabus files: ${syllabus.length}
- Syllabus available: ${syllabus.length > 0 ? 'Yes' : 'No'}

==================================================
1. COMPLETE SYLLABUS ANALYSIS
==================================================

Identify every actual unit in the uploaded syllabus.

For each unit, identify:
- Actual unit name and number.
- Chapters or main topics.
- Important subtopics.
- Definitions and fundamentals.
- Algorithms and methods.
- Numerical and programming topics.
- Diagrams and architecture.
- Comparison topics.
- Important long-answer topics.

Never invent unit names or syllabus chapters.

Create an internal unit-topic map before generating questions.

==================================================
2. PREVIOUS-YEAR PAPER ANALYSIS
==================================================

Analyze every uploaded previous-year paper.

For each question:
1. Extract its actual wording where readable.
2. Identify its topic.
3. Match it to a syllabus unit.
4. Identify its question type.
5. Extract actual marks when visible.
6. Record which paper contains it.
7. Identify repeated questions.
8. Identify variations of the same concept.

REPETITION RULES:

- Count only genuine repetitions.
- A question appearing in three separate papers has frequency 3.
- Similar wording may be grouped when it tests the same concept.
- Do not count unrelated questions as repetitions.
- Do not invent frequency.
- Do not treat a generated practice question as a previous-year question.
- If evidence is insufficient, use frequency 0.

==================================================
3. IMPORTANCE CLASSIFICATION
==================================================

Every generated question must have one of these importance labels:

- Very High
- High
- Medium
- Low

VERY HIGH:
Strong repetition across papers and strong syllabus relevance.

HIGH:
Repeated in papers or strongly emphasized in the syllabus.

MEDIUM:
Relevant syllabus topic with moderate or limited evidence.

LOW:
Useful additional practice with less evidence of repetition.

Do not classify every question as Very High or High.

Importance must be based on evidence, not guesses.

==================================================
4. UNIT-WISE QUESTION ORGANIZATION
==================================================

THIS SECTION IS EXTREMELY IMPORTANT.

The final generatedQuestions array MUST be grouped unit by unit.

The order must be:

UNIT 1
- All Unit 1 questions.
- Then UNIT 2.
- All Unit 2 questions.
- Then UNIT 3.
- Continue for every available unit.

Never mix questions from different units.

WITHIN EACH UNIT, SORT QUESTIONS BY MARKS IN ASCENDING ORDER.

Example:

UNIT 1

3 MARK QUESTIONS:
- Q1
- Q2
- Q3

4 MARK QUESTIONS:
- Q4
- Q5

5 MARK QUESTIONS:
- Q6
- Q7

7 MARK QUESTIONS:
- Q8
- Q9

Continue with other marks if present.

Then start UNIT 2 and repeat the same structure.

MARKS ORDER:
1. 1 mark
2. 2 marks
3. 3 marks
4. 4 marks
5. 5 marks
6. 6 marks
7. 7 marks
8. 8 marks
9. 9 marks
10. 10 marks
11. Other marks in ascending numerical order.
12. Questions with unavailable marks at the end of that unit.

Within questions having the same marks, prioritize:
1. Very High importance.
2. High importance.
3. Medium importance.
4. Low importance.

When importance is equal, place questions with higher genuine frequency first.

Do not move questions from one unit into another to balance question counts.

If a syllabus unit has fewer examinable topics, do not invent questions just to fill it.

==================================================
5. FOUNDATION-TO-ADVANCED SEQUENCE
==================================================

Within each unit and marks group, prefer this learning progression:

1. Basic definitions and terminology.
2. Fundamental concepts.
3. Main concepts and features.
4. Types and classifications.
5. Working and explanations.
6. Comparisons and applications.
7. Algorithms, diagrams and numerical problems.
8. Advanced problem-solving concepts.

Do not place an advanced concept before its necessary foundation when a clear dependency exists.

Do not generate duplicate questions.

Cover important chapters across every unit.

==================================================
6. QUESTION SOURCE CLASSIFICATION
==================================================

Every generated question must be classified using the existing "type" field.

Use exactly one of:

"Previous Year Question"

"Practice Question"

PREVIOUS YEAR QUESTION:
- The question is genuinely found in an uploaded previous-year paper.
- Preserve its original meaning and wording where possible.
- Do not label a newly written question as a previous-year question.

PRACTICE QUESTION:
- The question is generated from an important syllabus topic.
- It is not confirmed as an actual question in the uploaded papers.
- It may be based on a variation of a previous-year concept, but must not be presented as an actual previous-year question.

The "marksSource" field must separately identify the origin of the marks:

"Previous-year paper"
"Estimated"
"Not available"

Do not confuse question source with marks source.

==================================================
7. QUESTION TYPE CLASSIFICATION
==================================================

Use an appropriate questionType:

- Definition
- Short Answer
- Long Answer
- Difference / Comparison
- Advantages and Disadvantages
- Numerical
- Programming
- Diagram
- Explain Working
- Algorithm
- Application-Based

The questionType describes what the student must do.

Examples:

"Define artificial intelligence." -> Definition

"Differentiate between AI and ML." -> Difference / Comparison

"Explain the architecture of an expert system." -> Diagram or Long Answer

"Solve the following numerical problem." -> Numerical

==================================================
8. MARKS DETECTION AND ANSWER LENGTH
==================================================

Use this marks priority:

1. Actual visible marks from the original paper.
2. Marks of a directly equivalent question in another paper.
3. Estimated marks for a generated practice question.
4. null when marks cannot be reliably determined.

Never invent actual previous-year marks.

ANSWER LENGTH:

1-2 MARKS:
- Direct definition or answer.
- One or two essential points.
- No unnecessary explanation.

3 MARKS:
- Short introduction.
- Approximately three meaningful points.
- Small example when useful.

4 MARKS:
- Short introduction.
- Approximately four meaningful points.
- Example or application where useful.

5 MARKS:
- Introduction.
- Four to five meaningful points.
- Example, table or diagram when appropriate.

6-8 MARKS:
- Detailed explanation.
- Proper headings and subheadings.
- Important steps and components.
- Examples, tables, diagrams or code where relevant.

9-10 MARKS:
- Comprehensive answer.
- Clear introduction.
- Detailed explanation.
- Relevant examples, algorithms, tables or diagrams.
- Conclusion where appropriate.

MORE THAN 10 MARKS:
- Complete university-level answer.
- Cover all relevant subtopics.
- Explain every important point.
- Do not add irrelevant content.

Answers must match the marks, complexity and question type.

==================================================
9. ANSWER WRITING FORMAT
==================================================

DEFINITION:
- Give a technically correct definition.
- Explain it in simple language.
- Add an example when useful.

THEORY:
Use appropriate sections:

**Introduction:**

Short explanation.

**Explanation:**

1. **First point:** Explain clearly.
2. **Second point:** Explain clearly.
3. **Third point:** Explain clearly.

**Example:**

Relevant example.

**Conclusion:**

Short conclusion when appropriate.

COMPARISON:

Always use a Markdown table.

Example:

**Difference Between A and B**

| Basis | A | B |
|---|---|---|
| Meaning | Explanation | Explanation |
| Working | Explanation | Explanation |
| Purpose | Explanation | Explanation |
| Example | Example | Example |

ADVANTAGES AND DISADVANTAGES:

Use separate headings and numbered points.

NUMERICAL:

**Given:**

**Formula:**

**Calculation:**

**Final Answer:**

Show all important calculation steps.

PROGRAMMING:

**Explanation:**

**Program:**

Use a proper code block.

**Output:**

Show sample output when possible.

**Explanation of Code:**

Explain important lines.

DIAGRAM:

**Introduction:**

**Diagram:**

Provide a meaningful text-based diagram where appropriate.

**Explanation:**

Explain components.

**Working:**

Explain the process.

ALGORITHM:

**Purpose:**

**Algorithm:**

1. Start.
2. Perform the required steps.
3. Explain important decisions.
4. Stop.

**Pseudocode:**

Include when useful.

==================================================
10. PROFESSIONAL FORMATTING RULES
==================================================

- Use bold text for important headings.
- Use numbered lists for procedures.
- Use bullets for short lists.
- Use proper Markdown tables for comparisons.
- Use code blocks for programming.
- Use formulas clearly.
- Keep paragraphs short.
- Leave blank lines between sections.
- Explain technical terms in simple English.
- Avoid excessive bold formatting.
- Do not put the entire answer in one paragraph.
- Do not repeat the question unnecessarily.
- Do not repeat the same information.
- Do not use decorative emojis.
- Do not use HTML.
- Do not use unnecessary # or ## headings.
- Do not place the complete answer inside a code block.
- Do not write "Here is your answer".

The solution must be complete and suitable for university examinations.

==================================================
11. REPEATED QUESTIONS AND VARIATIONS
==================================================

Create repeatedQuestions containing genuinely repeated questions.

Each item must contain:

{
  "question": "Question text",
  "frequency": 2,
  "importance": "High",
  "topic": "Topic name",
  "unit": "Unit name",
  "marks": 4
}

Also identify question variations.

A variation means different wording that tests the same underlying concept.

For example:
- Explain the advantages of AI.
- Discuss the benefits of artificial intelligence.

These may be grouped as variations if they test the same concept.

Do not combine questions that test different concepts.

==================================================
12. MARKS DISTRIBUTION
==================================================

Analyze actual marks from the uploaded papers.

Count how many questions were found for each marks value.

For example:

{
  "marksDistribution": [
    {
      "marks": 3,
      "count": 12
    },
    {
      "marks": 4,
      "count": 8
    },
    {
      "marks": 7,
      "count": 6
    }
  ]
}

Use only actual extracted marks.

Do not include estimated generated-question marks in this historical distribution.

==================================================
13. UNIT-WISE WEIGHTAGE
==================================================

Analyze examination coverage for every unit.

Use actual available previous-year questions and marks.

For each unit, provide:

{
  "unit": "Unit 1",
  "questionCount": 8,
  "totalMarks": 35,
  "weightagePercentage": 25
}

Calculate weightage percentage using the available extracted marks:

Unit marks / Total extracted marks across all units * 100.

If marks are unavailable, explain the limitation and do not invent a percentage.

Do not confuse uploaded-paper coverage with a guaranteed future examination pattern.

==================================================
14. EXPECTED QUESTIONS
==================================================

Identify useful practice questions based on:

- Important syllabus concepts.
- Repetition patterns.
- Topics appearing in different question formats.
- Important topics not sufficiently represented in papers.
- Fundamental concepts needed for examinations.

These are evidence-based practice suggestions, NOT guaranteed exam predictions.

Use actual generated question references or question text.

==================================================
15. MISSING TOPICS
==================================================

Compare the complete syllabus with uploaded previous-year papers.

Identify important syllabus topics that do not appear in the uploaded papers.

For every missing topic, provide:
- Topic name.
- Unit.
- Reason it deserves attention.

Do not say a topic has never appeared in any examination if only a limited number of papers were uploaded.

Use wording such as:
"Not found in the uploaded papers."

==================================================
16. OUTPUT JSON STRUCTURE
==================================================

Return ONLY valid JSON.

Use this structure:

{
  "summary": "Overall document analysis",

  "totalPapers": ${papers.length},

  "syllabusAvailable": ${syllabus.length > 0},

  "repeatedQuestions": [
    {
      "question": "Question text",
      "frequency": 2,
      "importance": "Very High",
      "topic": "Topic name",
      "unit": "Unit name",
      "marks": 4
    }
  ],

  "questionVariations": [
    {
      "topic": "Topic name",
      "unit": "Unit name",
      "variations": [
        "First question wording",
        "Second question wording"
      ],
      "frequency": 2
    }
  ],

  "marksDistribution": [
    {
      "marks": 3,
      "count": 10
    }
  ],

  "unitWeightage": [
    {
      "unit": "Unit 1",
      "questionCount": 8,
      "totalMarks": 35,
      "weightagePercentage": 25
    }
  ],

  "expectedQuestions": [
    {
      "question": "Practice question",
      "unit": "Unit name",
      "topic": "Topic name",
      "reason": "Evidence-based reason"
    }
  ],

  "missingTopics": [
    {
      "topic": "Topic name",
      "unit": "Unit name",
      "reason": "Not found in uploaded papers but present in syllabus"
    }
  ],

  "importantTopics": [
    {
      "topic": "Topic name",
      "importance": "High",
      "reason": "Evidence-based reason",
      "unit": "Unit name"
    }
  ],

  "unitAnalysis": [
    {
      "unit": "Actual syllabus unit name",
      "topics": [
        "Important topic 1",
        "Important topic 2"
      ]
    }
  ],

  "generatedQuestions": [
    {
      "number": 1,
      "question": "Complete exam question",
      "type": "Previous Year Question",
      "questionType": "Definition",
      "marks": 3,
      "marksSource": "Previous-year paper",
      "importance": "Very High",
      "frequency": 2,
      "topic": "Topic name",
      "unit": "Unit 1",
      "solution": "Complete formatted answer",
      "finalAnswer": "Short revision-friendly answer"
    }
  ],

  "studySuggestions": [
    "Study suggestion 1",
    "Study suggestion 2"
  ]
}

OUTPUT RULES:

- Keep every existing JSON field.
- The new analysis fields are additive.
- Do not rename existing fields.
- Do not omit generatedQuestions.
- Every question must contain a complete solution.
- Every question must contain a short finalAnswer.
- Return valid JSON only.
- Do not include Markdown code fences around JSON.

==================================================
17. FINAL VALIDATION
==================================================

Before returning JSON, verify:

QUESTION VALIDATION:
- Generate between 25 and ${questionLimit} questions.
- Cover available syllabus units.
- Avoid duplicate questions.
- Do not invent chapters.
- Each question has an accurate unit.
- Each question has a valid source classification.
- Each question has a valid importance classification.
- Each question has a valid questionType.
- Every question has a meaningful solution.

ORDER VALIDATION:
- Group questions by unit.
- Keep every unit's questions together.
- Sort marks in ascending order within each unit.
- Keep questions with unavailable marks at the end of their unit.
- Within the same marks group, prioritize importance and frequency.
- Number all questions sequentially from 1.

SOURCE VALIDATION:
- Previous Year Question means genuinely found in an uploaded paper.
- Practice Question means generated for preparation.
- marksSource describes the origin of the marks.
- Never invent previous-year frequency.

ANALYSIS VALIDATION:
- Repeated questions use genuine repetition.
- Variations represent the same underlying concept.
- Historical marks distribution uses extracted paper marks.
- Unit weightage uses available historical evidence.
- Missing topics are compared against the uploaded syllabus.
- Expected questions are not guaranteed predictions.

ANSWER VALIDATION:
- Answers match marks.
- Comparison questions contain proper Markdown tables.
- Numerical answers show calculations.
- Programming answers contain relevant code.
- Diagram questions contain meaningful diagrams or explanations.
- Answers use simple English.
- Markdown is valid and readable.

Return valid JSON only.
`;
};

// ======================================================
// QUESTION ORDERING
// ======================================================

const sortQuestionsByUnitAndMarks = (
  questions,
  unitAnalysis,
) => {
  const unitOrder = new Map();

  (unitAnalysis || []).forEach((item, index) => {
    if (item.unit) {
      unitOrder.set(
        String(item.unit).trim().toLowerCase(),
        index,
      );
    }
  });

  return questions
    .map((question, originalIndex) => ({
      ...question,
      originalIndex,
    }))
    .sort((a, b) => {
      const unitA = String(a.unit || 'Not available')
        .trim()
        .toLowerCase();

      const unitB = String(b.unit || 'Not available')
        .trim()
        .toLowerCase();

      const orderA = unitOrder.has(unitA)
        ? unitOrder.get(unitA)
        : Number.MAX_SAFE_INTEGER;

      const orderB = unitOrder.has(unitB)
        ? unitOrder.get(unitB)
        : Number.MAX_SAFE_INTEGER;

      if (orderA !== orderB) {
        return orderA - orderB;
      }

      if (unitA !== unitB) {
        return unitA.localeCompare(unitB);
      }

      const marksA =
        typeof a.marks === 'number'
          ? a.marks
          : Number.MAX_SAFE_INTEGER;

      const marksB =
        typeof b.marks === 'number'
          ? b.marks
          : Number.MAX_SAFE_INTEGER;

      if (marksA !== marksB) {
        return marksA - marksB;
      }

      const importanceOrder = {
        'Very High': 0,
        High: 1,
        Medium: 2,
        Low: 3,
      };

      const importanceA =
        importanceOrder[a.importance] ?? 4;

      const importanceB =
        importanceOrder[b.importance] ?? 4;

      if (importanceA !== importanceB) {
        return importanceA - importanceB;
      }

      const frequencyA = Number(a.frequency) || 0;
      const frequencyB = Number(b.frequency) || 0;

      if (frequencyA !== frequencyB) {
        return frequencyB - frequencyA;
      }

      return a.originalIndex - b.originalIndex;
    })
    .map((question, index) => {
      const { originalIndex, ...cleanQuestion } = question;

      return {
        ...cleanQuestion,
        number: index + 1,
      };
    });
};

// ======================================================
// RESPONSE PARSING AND VALIDATION
// ======================================================

const parseAnalysisResponse = (
  resultText,
  finishReason,
  provider,
) => {
  if (!resultText || !String(resultText).trim()) {
    const error = new Error(
      `${provider} returned an empty response.`,
    );

    error.retryable = true;
    error.code = 'EMPTY_RESPONSE';

    throw error;
  }

  if (
    finishReason === 'MAX_TOKENS' ||
    finishReason === 'length'
  ) {
    const error = new Error(
      `${provider} response was truncated because it exceeded the output limit.`,
    );

    error.retryable = false;
    error.code = 'MAX_TOKENS';

    throw error;
  }

  let cleanedText = String(resultText).trim();

  cleanedText = cleanedText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');

  let result;

  try {
    result = JSON.parse(cleanedText);
  } catch {
    const error = new Error(
      `${provider} returned incomplete or invalid JSON.`,
    );

    error.retryable = true;
    error.code = 'INVALID_JSON';

    throw error;
  }

  if (
    !result ||
    !Array.isArray(result.generatedQuestions) ||
    result.generatedQuestions.length === 0
  ) {
    const error = new Error(
      `${provider} did not return generated questions.`,
    );

    error.retryable = true;
    error.code = 'INVALID_RESULT';

    throw error;
  }

  const questions = result.generatedQuestions;

  if (
    questions.length < MIN_QUESTIONS ||
    questions.length > MAX_QUESTIONS
  ) {
    const error = new Error(
      `${provider} generated ${questions.length} questions. Expected ${MIN_QUESTIONS}-${MAX_QUESTIONS}.`,
    );

    error.retryable = true;
    error.code = 'INVALID_QUESTION_COUNT';

    throw error;
  }

  result.unitAnalysis =
    Array.isArray(result.unitAnalysis)
      ? result.unitAnalysis
      : [];

  result.generatedQuestions = questions.map(
    question => ({
      ...question,

      marks:
        typeof question.marks === 'number' &&
        Number.isFinite(question.marks)
          ? question.marks
          : null,

      marksSource:
        question.marksSource || 'Not available',

      type:
        question.type === 'Previous Year Question'
          ? 'Previous Year Question'
          : 'Practice Question',

      questionType:
        question.questionType || 'Short Answer',

      importance:
        ['Very High', 'High', 'Medium', 'Low'].includes(
          question.importance,
        )
          ? question.importance
          : 'Medium',

      frequency:
        Math.max(0, Number(question.frequency) || 0),

      topic:
        question.topic || 'Not available',

      unit:
        question.unit || 'Not available',

      solution:
        question.solution || 'Solution not available.',

      finalAnswer:
        question.finalAnswer || 'Not available.',
    }),
  );

  // Group units and sort marks before numbering.
  result.generatedQuestions = sortQuestionsByUnitAndMarks(
    result.generatedQuestions,
    result.unitAnalysis,
  );

  // Preserve existing analysis fields.

  result.repeatedQuestions =
    Array.isArray(result.repeatedQuestions)
      ? result.repeatedQuestions
      : [];

  result.importantTopics =
    Array.isArray(result.importantTopics)
      ? result.importantTopics
      : [];

  result.studySuggestions =
    Array.isArray(result.studySuggestions)
      ? result.studySuggestions
      : [];

  // New analysis fields.

  result.questionVariations =
    Array.isArray(result.questionVariations)
      ? result.questionVariations
      : [];

  result.marksDistribution =
    Array.isArray(result.marksDistribution)
      ? result.marksDistribution
      : [];

  result.unitWeightage =
    Array.isArray(result.unitWeightage)
      ? result.unitWeightage
      : [];

  result.expectedQuestions =
    Array.isArray(result.expectedQuestions)
      ? result.expectedQuestions
      : [];

  result.missingTopics =
    Array.isArray(result.missingTopics)
      ? result.missingTopics
      : [];

  return result;
};

// ======================================================
// GEMINI GENERATION
// ======================================================

const generateWithGemini = async prompt => {
  const ai = await getAIClient();

  const response = await ai.models.generateContent({
    model: MODEL_NAME,
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      httpOptions: {
        timeout: GENERATION_TIMEOUT,
      },
      temperature: 0.3,
    },
  });

  return parseAnalysisResponse(
    response.text,
    response.candidates?.[0]?.finishReason,
    'Gemini',
  );
};

// ======================================================
// GROQ GENERATION
// ======================================================

const generateWithGroq = async prompt => {
  if (!process.env.GROQ_API_KEY) {
    throw new Error(
      'GROQ_API_KEY is missing from backend .env. Gemini also failed.',
    );
  }

  const controller = new AbortController();

  const timeout = setTimeout(
    () => controller.abort(),
    GENERATION_TIMEOUT,
  );

  try {
    const response = await fetch(
      'https://api.groq.com/openai/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            {
              role: 'system',
              content: `
You are PaperWise AI, an expert university examination answer writer.

Follow the complete user prompt.

Your highest priorities are:
1. Correct and complete answers.
2. Simple English.
3. Professional Markdown formatting.
4. Answers appropriate to marks.
5. Proper comparison tables.
6. Correct unit grouping.
7. Correct marks ordering within each unit.
8. Accurate previous-year question classification.

IMPORTANT:
- Group all questions by unit.
- Sort questions by marks in ascending order within each unit.
- Use the importance and frequency rules from the prompt.
- Do not invent previous-year questions or frequency.
- Do not invent actual marks.
- Use proper Markdown tables for comparisons.
- Use readable code blocks for programming.
- Show numerical calculations step by step.
- Return only valid JSON matching the requested structure.
              `.trim(),
            },
            {
              role: 'user',
              content: prompt,
            },
          ],
          temperature: 0.3,
          max_completion_tokens: GROQ_MAX_OUTPUT_TOKENS,
          response_format: {
            type: 'json_object',
          },
        }),
        signal: controller.signal,
      },
    );

    const responseData = await response.json();

    if (!response.ok) {
      const error = new Error(
        responseData.error?.message ||
          `Groq API request failed with status ${response.status}.`,
      );

      error.status = response.status;
      error.response = {
        status: response.status,
        headers: response.headers,
      };

      throw error;
    }

    const choice = responseData.choices?.[0];

    if (!choice?.message?.content) {
      const error = new Error(
        'Groq returned an empty response.',
      );

      error.retryable = true;
      error.code = 'EMPTY_RESPONSE';

      throw error;
    }

    return parseAnalysisResponse(
      choice.message.content,
      choice.finish_reason,
      'Groq',
    );
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(
        'Groq request timed out.',
      );

      timeoutError.retryable = true;
      timeoutError.code = 'ETIMEDOUT';

      throw timeoutError;
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
};

// ======================================================
// MAIN ANALYSIS FUNCTION
// GEMINI FIRST -> GROQ FALLBACK
// ======================================================

const analyzeDocuments = async documents => {
  if (!Array.isArray(documents) || documents.length === 0) {
    throw new Error('No documents were provided for analysis.');
  }

  const papers = documents.filter(
    doc => doc.category === 'papers',
  );

  const syllabus = documents.filter(
    doc => doc.category === 'syllabus',
  );

  let questionLimit = MAX_QUESTIONS;
  let fallbackIndex = 0;
  let lastGeminiError;

  console.log('========================================');
  console.log('Starting PaperWise AI analysis');
  console.log('========================================');

  console.log(`Papers: ${papers.length}`);
  console.log(`Syllabus files: ${syllabus.length}`);
  console.log(`Question target: ${MIN_QUESTIONS}-${MAX_QUESTIONS}`);
  console.log(`Primary provider: Gemini (${MODEL_NAME})`);
  console.log(`Fallback provider: Groq (${GROQ_MODEL})`);

  const createPrompt = () =>
    createAnalysisPrompt(
      documents,
      papers,
      syllabus,
      questionLimit,
    );

  // --------------------------------------------------
  // FIRST: TRY GEMINI
  // --------------------------------------------------

  if (process.env.GEMINI_API_KEY) {
    for (
      let attempt = 1;
      attempt <= MAX_ATTEMPTS;
      attempt++
    ) {
      try {
        console.log(
          `Gemini analysis attempt ${attempt}/${MAX_ATTEMPTS}`,
        );

        console.log(
          `Question limit: ${questionLimit}`,
        );

        const result = await generateWithGemini(
          createPrompt(),
        );

        console.log('========================================');
        console.log('Gemini analysis completed successfully');
        console.log(
          `Generated questions: ${result.generatedQuestions.length}`,
        );
        console.log('========================================');

        return result;
      } catch (error) {
        lastGeminiError = error;

        console.error('Gemini analysis failed:', {
          attempt,
          questionLimit,
          code: error.code,
          status: getErrorStatus(error),
          message: error.message,
        });

        if (
          [
            'MAX_TOKENS',
            'INVALID_JSON',
            'INVALID_RESULT',
            'INVALID_QUESTION_COUNT',
          ].includes(error.code)
        ) {
          if (
            fallbackIndex <
            QUESTION_FALLBACKS.length - 1
          ) {
            fallbackIndex++;

            questionLimit =
              QUESTION_FALLBACKS[fallbackIndex];

            console.log(
              `Reducing question limit to ${questionLimit} and retrying Gemini.`,
            );

            continue;
          }
        }

        if (!isRetryableError(error)) {
          console.log(
            'Gemini returned a non-retryable error. Switching to Groq.',
          );

          break;
        }

        if (attempt === MAX_ATTEMPTS) {
          console.log(
            'Gemini attempts exhausted. Switching to Groq.',
          );

          break;
        }

        const delay = getRetryDelay(error, attempt);

        console.log(
          `Gemini temporary error. Retrying in ${delay / 1000} seconds.`,
        );

        await sleep(delay);
      }
    }
  } else {
    lastGeminiError = new Error(
      'GEMINI_API_KEY is missing from backend .env.',
    );

    console.log(
      'Gemini API key is missing. Switching directly to Groq.',
    );
  }

  // --------------------------------------------------
  // SECOND: FALL BACK TO GROQ
  // --------------------------------------------------

  console.log('========================================');
  console.log('Switching to Groq AI');
  console.log('========================================');

  if (!process.env.GROQ_API_KEY) {
    throw new Error(
      `Gemini failed and GROQ_API_KEY is missing. Gemini error: ${
        lastGeminiError?.message || 'Unknown error'
      }`,
    );
  }

  let lastGroqError;

  for (
    let attempt = 1;
    attempt <= GROQ_MAX_ATTEMPTS;
    attempt++
  ) {
    try {
      console.log(
        `Groq analysis attempt ${attempt}/${GROQ_MAX_ATTEMPTS}`,
      );

      console.log(
        `Question limit: ${questionLimit}`,
      );

      const result = await generateWithGroq(
        createPrompt(),
      );

      console.log('========================================');
      console.log('Groq analysis completed successfully');
      console.log(
        `Generated questions: ${result.generatedQuestions.length}`,
      );
      console.log('========================================');

      return result;
    } catch (error) {
      lastGroqError = error;

      console.error('Groq analysis failed:', {
        attempt,
        questionLimit,
        code: error.code,
        status: getErrorStatus(error),
        message: error.message,
      });

      if (
        [
          'MAX_TOKENS',
          'INVALID_JSON',
          'INVALID_RESULT',
          'INVALID_QUESTION_COUNT',
        ].includes(error.code)
      ) {
        if (
          fallbackIndex <
          QUESTION_FALLBACKS.length - 1
        ) {
          fallbackIndex++;

          questionLimit =
            QUESTION_FALLBACKS[fallbackIndex];

          console.log(
            `Reducing question limit to ${questionLimit} and retrying Groq.`,
          );

          continue;
        }
      }

      if (
        !isRetryableError(error) ||
        attempt === GROQ_MAX_ATTEMPTS
      ) {
        break;
      }

      const delay = getRetryDelay(error, attempt);

      console.log(
        `Groq temporary error. Retrying in ${delay / 1000} seconds.`,
      );

      await sleep(delay);
    }
  }

  // --------------------------------------------------
  // BOTH PROVIDERS FAILED
  // --------------------------------------------------

  console.error('========================================');
  console.error('PaperWise AI analysis failed');
  console.error('========================================');

  throw new Error(
    `Both AI providers failed. Gemini: ${
      lastGeminiError?.message || 'Unknown error'
    }. Groq: ${
      lastGroqError?.message || 'Unknown error'
    }.`,
  );
};

// ======================================================
// EXPORTS
// ======================================================

module.exports = {
  testGemini,
  analyzeDocuments,
};
