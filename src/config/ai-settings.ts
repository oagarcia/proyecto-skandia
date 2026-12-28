export const aiSettings = {
    // Set to true to only accept models from allowedModels, both in the dropdown and in /api/analyze.
    // When false, any well-formed Gemini model ID is accepted (see validateModel).
    restrictModels: false,

    // List of models that are allowed to be selected when restrictModels is true
    // Examples: 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-1.0-pro'
    allowedModels: [
        'gemini-4-hydrogen',
        'gemini-4-carbon',
        'gemini-pro-latest',
        'gemini-flash-lite-latest',
        'gemini-flash-latest',
        'gemini-2.5-pro',
        'gemini-2.5-flash-lite',
        'gemini-2.0-flash-lite',
        'gemini-2.0-flash'
    ],

    // The model to select by default. 
    // Must be in the allowedModels list if restrictModels is true.
    defaultModel: 'gemini-4-hydrogen',

    // Fast model that plans the news searches before the analysis. Must be in the allowedModels list.
    newsPlannerModel: 'gemini-flash-lite-latest'
};
