# ---------- Stage 1: compilazione con Maven ----------
FROM maven:3.9-eclipse-temurin-17 AS build
WORKDIR /app

# Prima solo il pom: questo strato si ricostruisce solo se cambiano le dipendenze
COPY pom.xml .
RUN mvn -B dependency:go-offline

# Poi il codice sorgente
COPY src ./src
RUN mvn -B package -DskipTests

# ---------- Stage 2: esecuzione con solo la JRE ----------
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=build /app/target/*.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]