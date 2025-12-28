
import { GoogleGenAI, Type, GenerateContentResponse } from "@google/genai";
import { ProjectSpec, SubTask } from "../types";

export class GeminiService {
  private ai: GoogleGenAI;

  constructor() {
    this.ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });
  }

  async generateSpec(prompt: string): Promise<Partial<ProjectSpec>> {
    const response = await this.ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: `Generate a technical specification and task breakdown for the following project: ${prompt}. 
      Also suggest a realistic due date in YYYY-MM-DD format based on today's date (${new Date().toISOString().split('T')[0]}).
      IMPORTANT: For each task, identify which other tasks (by title) MUST be completed before it can start. Add these to a 'dependencyTitles' array.`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            objective: { type: Type.STRING },
            specs: { type: Type.STRING, description: "Markdown format technical spec" },
            dueDate: { type: Type.STRING, description: "Suggested due date in YYYY-MM-DD format" },
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  estimatedTime: { type: Type.STRING },
                  dependencyTitles: { 
                    type: Type.ARRAY, 
                    items: { type: Type.STRING },
                    description: "Titles of tasks that this task depends on"
                  }
                },
                required: ["title", "description"]
              }
            }
          },
          required: ["title", "objective", "specs", "tasks", "dueDate"]
        }
      }
    });

    try {
      const data = JSON.parse(response.text || '{}');
      return data;
    } catch (e) {
      console.error("Failed to parse JSON response", e);
      throw new Error("Malformed AI response");
    }
  }

  async summarizeProjectProgress(project: ProjectSpec): Promise<string> {
    const completedTasks = project.tasks.filter(t => t.completed).map(t => t.title).join(', ');
    const pendingTasks = project.tasks.filter(t => !t.completed).map(t => t.title).join(', ');
    
    const prompt = `
      Summarize the progress for this project in a "Commander's Briefing" style. 
      Project Title: ${project.title}
      Objective: ${project.objective}
      Completed: ${completedTasks || 'None yet'}
      Remaining: ${pendingTasks || 'All done!'}
      Due Date: ${project.dueDate || 'Not set'}
      
      Provide a concise (2-3 sentences) strategic overview of current status and any risks or next focus areas.
    `;

    const response = await this.ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        systemInstruction: "You are the SpecEngine Commander. Provide high-level, professional project status briefings."
      }
    });

    return response.text || "Summary unavailable.";
  }

  async reprioritizeTasks(project: ProjectSpec): Promise<{taskId: string, reason: string}[]> {
    const taskInfo = project.tasks.map(t => ({
      id: t.id,
      title: t.title,
      description: t.description,
      completed: t.completed,
      estimatedTime: t.estimatedTime,
      dependencies: t.dependencies
    }));

    const prompt = `
      As a Project Commander, re-prioritize the following tasks to optimize execution.
      Project Objective: ${project.objective}
      Due Date: ${project.dueDate || 'Not set'}
      Current Tasks: ${JSON.stringify(taskInfo)}

      Criteria for re-ordering:
      1. Urgency: Tasks closer to the due date.
      2. Quick Wins: Lower estimated time tasks that can be cleared early.
      3. Critical Path: Tasks that unlock more dependencies for other work.
      4. Current Progress: Focus on unfinished work but keep context of completed work.

      Return a JSON array of objects with 'taskId' and a brief 'reason' for its new priority rank.
      The array MUST be ordered by priority (highest priority/first task to do at index 0).
    `;

    const response = await this.ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              taskId: { type: Type.STRING },
              reason: { type: Type.STRING }
            },
            required: ["taskId", "reason"]
          }
        }
      }
    });

    try {
      return JSON.parse(response.text || '[]');
    } catch (e) {
      console.error("Failed to parse prioritization response", e);
      return [];
    }
  }

  async generateMilestoneImage(prompt: string): Promise<string | null> {
    const response = await this.ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [
          { text: `A futuristic, high-tech abstract visualization of a software project milestone: ${prompt}. Cinematic lighting, 8k, blueprints and holograms.` },
        ],
      },
      config: {
        imageConfig: {
          aspectRatio: "16:9"
        }
      }
    });

    for (const part of response.candidates?.[0]?.content.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    return null;
  }
}

export const geminiService = new GeminiService();
