package com.givemepic.backend.media.service;

import java.util.List;

public interface EmbeddingProvider {

    String modelName();

    List<Float> embed(String text);

    default List<List<Float>> embedBatch(List<String> texts) {
        if (texts == null || texts.isEmpty()) {
            return List.of();
        }
        return texts.stream().map(this::embed).toList();
    }
}
