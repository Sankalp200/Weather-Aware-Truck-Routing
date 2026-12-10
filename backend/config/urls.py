from django.urls import path
from api.views import prepare, score, searches

urlpatterns = [
    path("api/prepare/", prepare),
    path("api/score/", score),
    path("api/searches/", searches),
]
